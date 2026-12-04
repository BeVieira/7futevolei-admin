import { Prisma } from "@prisma/client";
import {
  inSerializableTransaction,
  notifyRouted,
  routeAwaitingEnrollments,
} from "./enrollment-service";

// Juntar um convidado (`Guest`) numa conta ou em outro convidado: é a mesma
// pessoa. Usado quando o convidado cria a conta e loga no mesmo aparelho
// ("juntar ao meu perfil") e quando o admin junta duplicados em "Alunos".

export class GuestMergeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuestMergeError";
  }
}

export type MergeTarget = { userId: number } | { guestId: number };

export type MergeResult = {
  // Inscrições que passaram pro destino.
  moved: number;
  // Inscrições que ficaram no convidado porque o destino já estava inscrito
  // naquele horário (aí o convidado não é apagado).
  conflicts: number;
};

/**
 * Passa as inscrições do convidado pro destino — menos as dos horários em
 * que o destino já está inscrito (não dá pra ter duas vagas da mesma pessoa
 * no horário; essas ficam no convidado pro admin resolver). O nível e o
 * lado do convidado completam o destino só se ele não tiver os seus. Sem
 * inscrição sobrando, o convidado é apagado.
 */
type Routed = Awaited<ReturnType<typeof routeAwaitingEnrollments>>;

async function mergeGuestInto(
  tx: Prisma.TransactionClient,
  guestId: number,
  target: MergeTarget,
  // Quem saiu do "aguardando nível" pra turma, pra avisar depois do commit.
  routed: Routed,
): Promise<MergeResult> {
  if ("guestId" in target && target.guestId === guestId) {
    throw new GuestMergeError("Não dá pra juntar um convidado com ele mesmo");
  }

  const guest = await tx.guest.findUnique({
    where: { id: guestId },
    include: { enrollments: { select: { id: true, timeSlotId: true } } },
  });
  if (!guest) throw new GuestMergeError("Convidado não encontrado");

  const targetWhere =
    "userId" in target
      ? { userId: target.userId }
      : { guestId: target.guestId };
  const targetSlots = new Set(
    (
      await tx.enrollment.findMany({
        where: targetWhere,
        select: { timeSlotId: true },
      })
    ).map(e => e.timeSlotId),
  );

  const movable = guest.enrollments.filter(e => !targetSlots.has(e.timeSlotId));
  if (movable.length > 0) {
    await tx.enrollment.updateMany({
      where: { id: { in: movable.map(e => e.id) } },
      data:
        "userId" in target
          ? { guestId: null, userId: target.userId }
          : { guestId: target.guestId },
    });
  }

  if ("userId" in target) {
    const user = await tx.user.findUnique({ where: { id: target.userId } });
    if (!user) throw new GuestMergeError("Conta não encontrada");
    await tx.user.update({
      where: { id: user.id },
      data: {
        level: user.level ?? guest.level,
        preferredSide: user.preferredSide ?? guest.side,
      },
    });
  } else {
    const other = await tx.guest.findUnique({ where: { id: target.guestId } });
    if (!other) throw new GuestMergeError("Convidado não encontrado");
    await tx.guest.update({
      where: { id: other.id },
      data: { level: other.level ?? guest.level },
    });
  }

  const conflicts = guest.enrollments.length - movable.length;
  if (conflicts === 0) {
    await tx.guest.delete({ where: { id: guest.id } });
    // O código do aparelho do convidado apagado passa pro destino (se ele
    // não tem um) — senão aquele aparelho deixaria de reconhecer a pessoa.
    // Só depois do delete: o hash é único.
    if ("guestId" in target && guest.deviceTokenHash) {
      const other = await tx.guest.findUniqueOrThrow({
        where: { id: target.guestId },
      });
      if (!other.deviceTokenHash) {
        await tx.guest.update({
          where: { id: other.id },
          data: { deviceTokenHash: guest.deviceTokenHash },
        });
      }
    }
  }

  // Com nível no destino, o que estava "aguardando nível" (do convidado ou
  // do destino) entra nas turmas agora.
  const targetLevel =
    "userId" in target
      ? (await tx.user.findUniqueOrThrow({ where: { id: target.userId } }))
          .level
      : (await tx.guest.findUniqueOrThrow({ where: { id: target.guestId } }))
          .level;
  if (targetLevel !== null) {
    routed.push(...(await routeAwaitingEnrollments(tx, target, targetLevel)));
  }

  return { moved: movable.length, conflicts };
}

// Admin juntando um convidado duplicado em outra pessoa.
export async function mergeGuest(guestId: number, target: MergeTarget) {
  const routed: Routed = [];
  const result = await inSerializableTransaction(tx => {
    routed.length = 0;
    return mergeGuestInto(tx, guestId, target, routed);
  });
  notifyRouted(routed);
  return result;
}

// O usuário logado assumindo os convidados deste aparelho (pelos hashes dos
// códigos que o aparelho guarda).
export async function claimGuestsForUser(
  userId: number,
  deviceTokenHashes: string[],
) {
  const routed: Routed = [];
  const result = await inSerializableTransaction(async tx => {
    routed.length = 0;
    const guests = await tx.guest.findMany({
      where: { deviceTokenHash: { in: deviceTokenHashes } },
      select: { id: true },
    });
    const total: MergeResult = { moved: 0, conflicts: 0 };
    for (const guest of guests) {
      const merged = await mergeGuestInto(tx, guest.id, { userId }, routed);
      total.moved += merged.moved;
      total.conflicts += merged.conflicts;
    }
    return { guests: guests.length, ...total };
  });
  notifyRouted(routed);
  return result;
}
