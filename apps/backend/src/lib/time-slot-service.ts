import { Prisma, Side } from "@prisma/client";
import { prisma } from "./prisma";
import {
  AlreadyEnrolledError,
  GuestNotFoundError,
  LevelNotAvailableError,
  PreferredSideMissingError,
  UserNotFoundError,
  demoteTurmaOverflow,
  inSerializableTransaction,
  notifyRebalance,
  promoteWaitlist,
  promoteWaitlistBothSides,
  recipientsOf,
  routeAwaitingInTimeSlot,
  sideCapacityOfCourt,
} from "./enrollment-service";
import { notifyTimeSlotDeleted } from "./enrollment-notifications";

// Horários (`TimeSlot`) e turmas (`Court`) do admin: postar o rascunho do
// dia, editar/excluir horário, acrescentar/editar/remover turma. Tudo que
// muda as vagas de uma turma reencaixa a fila daquele nível na mesma
// transação e avisa depois do commit.

export const DEFAULT_COURT_CAPACITY = 8;
export const MAX_COURTS_PER_TIME_SLOT = 8;

export class TimeSlotAlreadyExistsError extends Error {
  constructor(startTime: string) {
    super(`Já existe o horário das ${startTime} nesse dia`);
    this.name = "TimeSlotAlreadyExistsError";
  }
}

export class TooManyCourtsError extends Error {
  constructor(max: number) {
    super(`Um horário tem no máximo ${max} turmas`);
    this.name = "TooManyCourtsError";
  }
}

export class LastCourtError extends Error {
  constructor(
    message = "O horário precisa de pelo menos uma turma — para tirar tudo, exclua o horário",
  ) {
    super(message);
    this.name = "LastCourtError";
  }
}

// Turma exclusiva de um nível: com gente dentro, o nível não muda (quem
// está nela é do nível antigo).
export class CourtNotEmptyError extends Error {
  constructor(
    message = "Só dá pra mudar o nível de uma turma sem ninguém confirmado nela",
  ) {
    super(message);
    this.name = "CourtNotEmptyError";
  }
}

// Quem o admin inscreve: usuário cadastrado (lado do perfil), convidado que
// já existe (lado dele, ou o informado) ou convidado novo pelo nome (com o
// nível, se o admin já souber).
export type AdminEnrollee =
  | { userId: number }
  | { guestId: number; side?: Side }
  | { guestName: string; side: Side; level?: string | null };

export type NewTimeSlot = {
  startTime: string;
  endTime: string;
  courts: { classLevel: string }[];
  enrollees: AdminEnrollee[];
};

export const timeSlotWithEnrollments = {
  courts: { orderBy: { id: "asc" } },
  enrollments: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      user: { select: { name: true } },
      guest: { select: { name: true } },
    },
  },
} satisfies Prisma.TimeSlotInclude;

/**
 * Posta o rascunho do admin: cria os horários do dia, as turmas de cada um
 * e as inscrições prévias numa transação só — ou entra tudo, ou nada (um
 * aluno sem lado no perfil, ou com nível sem turma no horário, derruba o
 * lote inteiro, sem deixar horário pela metade visível pros alunos). As
 * inscrições seguem a mesma regra da inscrição avulsa (`placeInTurma`),
 * calculada em memória na ordem do rascunho. O `createdAt` é escalonado de
 * 1 ms em 1 ms pra fila FIFO respeitar a ordem do rascunho.
 */
export async function createTimeSlotsWithEnrollees(
  date: Date,
  lockAt: string | null,
  slots: NewTimeSlot[],
) {
  return inSerializableTransaction(async tx => {
    const existing = await tx.timeSlot.findFirst({
      where: { date, startTime: { in: slots.map(s => s.startTime) } },
    });
    if (existing) throw new TimeSlotAlreadyExistsError(existing.startTime);

    const enrollees = slots.flatMap(s => s.enrollees);
    const userIds = [
      ...new Set(enrollees.flatMap(e => ("userId" in e ? [e.userId] : []))),
    ];
    const guestIds = [
      ...new Set(enrollees.flatMap(e => ("guestId" in e ? [e.guestId] : []))),
    ];

    const [users, guests] = await Promise.all([
      tx.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, preferredSide: true, level: true },
      }),
      tx.guest.findMany({
        where: { id: { in: guestIds } },
        select: { id: true, name: true, side: true, level: true },
      }),
    ]);
    const usersById = new Map(users.map(u => [u.id, u]));
    const guestsById = new Map(guests.map(g => [g.id, g]));

    for (const userId of userIds) {
      const user = usersById.get(userId);
      if (!user) throw new UserNotFoundError();
      if (!user.preferredSide) {
        throw new PreferredSideMissingError(
          `${user.name} ainda não escolheu o lado no perfil`,
        );
      }
    }
    for (const guestId of guestIds) {
      if (!guestsById.has(guestId)) throw new GuestNotFoundError();
    }

    for (const slot of slots) {
      const seen = new Set<string>();
      for (const enrollee of slot.enrollees) {
        if ("guestName" in enrollee) continue;
        const [key, name] =
          "userId" in enrollee
            ? [`user-${enrollee.userId}`, usersById.get(enrollee.userId)!.name]
            : [
                `guest-${enrollee.guestId}`,
                guestsById.get(enrollee.guestId)!.name,
              ];
        if (seen.has(key)) {
          throw new AlreadyEnrolledError(
            `${name} está duas vezes no mesmo horário`,
          );
        }
        seen.add(key);
      }
    }

    const baseTime = Date.now();
    let sequence = 0;
    const createdIds: number[] = [];

    for (const slot of slots) {
      const timeSlot = await tx.timeSlot.create({
        data: {
          date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          lockAt,
          courts: {
            create: slot.courts.map(court => ({
              classLevel: court.classLevel,
              capacity: DEFAULT_COURT_CAPACITY,
            })),
          },
        },
        include: { courts: { orderBy: { id: "asc" } } },
      });
      createdIds.push(timeSlot.id);

      // Vagas tomadas por turma/lado, em memória, na ordem do rascunho.
      const taken = new Map<string, number>();

      for (const enrollee of slot.enrollees) {
        let who: { userId: number } | { guestId: number };
        let side: Side;
        let level: string | null;
        let name: string;
        if ("userId" in enrollee) {
          const user = usersById.get(enrollee.userId)!;
          who = { userId: user.id };
          side = user.preferredSide!;
          level = user.level;
          name = user.name;
        } else if ("guestId" in enrollee) {
          const guest = guestsById.get(enrollee.guestId)!;
          side = enrollee.side ?? guest.side;
          if (side !== guest.side) {
            await tx.guest.update({ where: { id: guest.id }, data: { side } });
            guestsById.set(guest.id, { ...guest, side });
          }
          who = { guestId: guest.id };
          level = guest.level;
          name = guest.name;
        } else {
          const guest = await tx.guest.create({
            data: {
              name: enrollee.guestName,
              side: enrollee.side,
              level: enrollee.level ?? null,
            },
          });
          who = { guestId: guest.id };
          side = enrollee.side;
          level = guest.level;
          name = guest.name;
        }

        let placement: {
          status: "CONFIRMED" | "WAITLISTED" | "AWAITING_LEVEL";
          courtId: number | null;
          classLevel: string | null;
        };
        if (level === null) {
          placement = {
            status: "AWAITING_LEVEL",
            courtId: null,
            classLevel: null,
          };
        } else {
          const turmas = timeSlot.courts.filter(c => c.classLevel === level);
          if (turmas.length === 0) {
            throw new LevelNotAvailableError(
              `${name} é ${level} e não há turma ${level} às ${slot.startTime}`,
            );
          }
          const court = turmas.find(
            c => (taken.get(`${c.id}-${side}`) ?? 0) < sideCapacityOfCourt(c),
          );
          if (court) {
            const key = `${court.id}-${side}`;
            taken.set(key, (taken.get(key) ?? 0) + 1);
            placement = {
              status: "CONFIRMED",
              courtId: court.id,
              classLevel: level,
            };
          } else {
            placement = {
              status: "WAITLISTED",
              courtId: null,
              classLevel: level,
            };
          }
        }

        await tx.enrollment.create({
          data: {
            timeSlotId: timeSlot.id,
            ...who,
            side,
            ...placement,
            createdAt: new Date(baseTime + sequence++),
          },
        });
      }
    }

    return tx.timeSlot.findMany({
      where: { id: { in: createdIds } },
      orderBy: { startTime: "asc" },
      include: timeSlotWithEnrollments,
    });
  });
}

// Horário e trava: não mexem nas vagas. Trocar o início pra um horário que
// já existe no dia responde `TimeSlotAlreadyExistsError`.
export async function updateTimeSlot(
  timeSlotId: number,
  data: { startTime?: string; endTime?: string; lockAt?: string | null },
) {
  try {
    return await prisma.timeSlot.update({ where: { id: timeSlotId }, data });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      data.startTime
    ) {
      throw new TimeSlotAlreadyExistsError(data.startTime);
    }
    throw error;
  }
}

// Exclui o horário (cascade nas turmas e inscrições) e avisa quem estava
// inscrito. Os `userId` são lidos na mesma transação do delete, antes dele,
// pra não perder quem se inscreveu no meio.
export async function deleteTimeSlotAndNotify(timeSlotId: number) {
  const { timeSlot, recipients } = await inSerializableTransaction(async tx => {
    const timeSlot = await tx.timeSlot.findUniqueOrThrow({
      where: { id: timeSlotId },
      include: { enrollments: { select: { id: true, userId: true } } },
    });

    await tx.timeSlot.delete({ where: { id: timeSlotId } });

    return { timeSlot, recipients: recipientsOf(timeSlot.enrollments) };
  });

  void notifyTimeSlotDeleted(timeSlot, recipients);
}

// Turma nova num horário já postado: sobe da espera daquele nível quem
// couber nela, e entra quem aguardava turma desse nível.
export async function addCourtToTimeSlot(
  timeSlotId: number,
  classLevel: string,
) {
  const { timeSlot, court, promoted } = await inSerializableTransaction(
    async tx => {
      const timeSlot = await tx.timeSlot.findUniqueOrThrow({
        where: { id: timeSlotId },
      });
      const courtsCount = await tx.court.count({ where: { timeSlotId } });
      if (courtsCount >= MAX_COURTS_PER_TIME_SLOT) {
        throw new TooManyCourtsError(MAX_COURTS_PER_TIME_SLOT);
      }
      const court = await tx.court.create({
        data: { timeSlotId, classLevel, capacity: DEFAULT_COURT_CAPACITY },
      });
      const promoted = [
        ...(await promoteWaitlistBothSides(tx, timeSlotId, classLevel)),
        ...(await routeAwaitingInTimeSlot(tx, timeSlotId, classLevel)),
      ];
      return { timeSlot, court, promoted };
    },
  );

  notifyRebalance(timeSlot, {
    promoted: recipientsOf(promoted),
    demoted: [],
  });
  return court;
}

/**
 * Nível e/ou capacidade da turma.
 * - Nível: só com a turma vazia de confirmados (`CourtNotEmptyError`) — ela
 *   passa a receber a espera do nível novo e quem aguardava turma dele.
 * - Capacidade maior: sobe da espera do nível; menor: os últimos a entrar
 *   na turma voltam pra espera (`demoteTurmaOverflow`).
 */
export async function updateCourt(
  courtId: number,
  data: { classLevel?: string; capacity?: number },
) {
  const { timeSlot, court, promoted, demoted } =
    await inSerializableTransaction(async tx => {
      const current = await tx.court.findUniqueOrThrow({
        where: { id: courtId },
      });
      if (
        data.classLevel !== undefined &&
        data.classLevel !== current.classLevel
      ) {
        const confirmed = await tx.enrollment.count({
          where: { courtId, status: "CONFIRMED" },
        });
        if (confirmed > 0) throw new CourtNotEmptyError();
      }

      const court = await tx.court.update({ where: { id: courtId }, data });
      const timeSlot = await tx.timeSlot.findUniqueOrThrow({
        where: { id: court.timeSlotId },
      });
      const demoted = await demoteTurmaOverflow(tx, court);
      const promoted = [
        ...(await promoteWaitlistBothSides(
          tx,
          court.timeSlotId,
          court.classLevel,
        )),
        ...(await routeAwaitingInTimeSlot(
          tx,
          court.timeSlotId,
          court.classLevel,
        )),
      ];
      return { timeSlot, court, promoted, demoted };
    });

  notifyRebalance(timeSlot, {
    promoted: recipientsOf(promoted),
    demoted: recipientsOf(demoted),
  });
  return court;
}

// Remove a turma: quem estava nela vai pra outra turma do mesmo nível com
// vaga, na ordem da fila, ou volta pra espera do nível. A última turma não
// sai (o horário ficaria sem vaga nenhuma); pra isso existe excluir o
// horário.
export async function deleteCourt(courtId: number) {
  const { timeSlot, promoted, demoted } = await inSerializableTransaction(
    async tx => {
      const court = await tx.court.findUniqueOrThrow({
        where: { id: courtId },
      });
      const courtsCount = await tx.court.count({
        where: { timeSlotId: court.timeSlotId },
      });
      if (courtsCount <= 1) throw new LastCourtError();

      const displaced = await tx.enrollment.findMany({
        where: { courtId, status: "CONFIRMED" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      // Voltam pra espera do nível e a espera inteira é reprocessada: quem
      // estava na turma removida entrou antes de quem está na espera, então
      // tem prioridade nas vagas das outras turmas do nível.
      await tx.enrollment.updateMany({
        where: { id: { in: displaced.map(e => e.id) } },
        data: { status: "WAITLISTED", courtId: null },
      });
      await tx.court.delete({ where: { id: courtId } });

      const promoted = [];
      for (const side of ["LEFT", "RIGHT"] as const) {
        promoted.push(
          ...(await promoteWaitlist(
            tx,
            court.timeSlotId,
            court.classLevel,
            side,
          )),
        );
      }
      const displacedIds = new Set(displaced.map(e => e.id));
      const promotedIds = new Set(promoted.map(e => e.id));
      const timeSlot = await tx.timeSlot.findUniqueOrThrow({
        where: { id: court.timeSlotId },
      });
      return {
        timeSlot,
        // Quem estava na espera e subiu (não quem só mudou de turma).
        promoted: promoted.filter(e => !displacedIds.has(e.id)),
        // Quem estava na turma removida e não coube em outra.
        demoted: displaced.filter(e => !promotedIds.has(e.id)),
      };
    },
  );

  notifyRebalance(timeSlot, {
    promoted: recipientsOf(promoted),
    demoted: recipientsOf(demoted),
  });
}
