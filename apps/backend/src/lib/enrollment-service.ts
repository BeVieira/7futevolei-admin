import { createHash, randomBytes } from "crypto";
import { Prisma, Side } from "@prisma/client";
import { prisma } from "./prisma";
import { isClassSessionLocked } from "./class-session-lock";
import {
  CourtAssignedRecipient,
  EnrollmentRecipient,
  notifyCourtAssigned,
  notifyEnrollmentRemoved,
  notifyWaitlistDemotion,
  notifyWaitlistPromotion,
} from "./enrollment-notifications";

// O aluno se inscreve no **horário**, e o sistema coloca na turma do nível
// dele: cada turma (`Court`) é exclusiva de um nível, e a vaga e a fila são
// da turma. Regras (ver `placeInTurma`):
// - com nível: a 1ª turma daquele nível (pela numeração) com vaga no lado
//   dele; sem vaga, lista de espera daquele nível (FIFO por nível e lado);
//   sem nenhuma turma do nível no horário, recusa;
// - sem nível: "aguardando nível" — não ocupa vaga até o admin classificar
//   a pessoa; aí entra na turma (ou na espera) como qualquer inscrição.
// O nível usado é o da pessoa **na hora da inscrição** (`Enrollment.classLevel`):
// mudar o nível depois só vale pras próximas inscrições.

export class EnrollmentNotFoundError extends Error {
  constructor(message = "Enrollment not found") {
    super(message);
    this.name = "EnrollmentNotFoundError";
  }
}

export class TimeSlotLockedError extends Error {
  constructor(
    message = "A lista de inscritos está trancada, não é mais possível cancelar",
  ) {
    super(message);
    this.name = "TimeSlotLockedError";
  }
}

export class AlreadyEnrolledError extends Error {
  constructor(message = "Já inscrito neste horário") {
    super(message);
    this.name = "AlreadyEnrolledError";
  }
}

// Usuário cadastrado se inscreve sempre no lado do perfil; sem ele não dá
// pra escolher o lado da inscrição.
export class PreferredSideMissingError extends Error {
  constructor(
    message = "Escolha seu lado preferido no perfil antes de se inscrever",
  ) {
    super(message);
    this.name = "PreferredSideMissingError";
  }
}

export class UserNotFoundError extends Error {
  constructor(message = "User not found") {
    super(message);
    this.name = "UserNotFoundError";
  }
}

export class GuestNotFoundError extends Error {
  constructor(message = "Guest not found") {
    super(message);
    this.name = "GuestNotFoundError";
  }
}

// O horário não tem turma do nível da pessoa.
export class LevelNotAvailableError extends Error {
  constructor(message = "Não há turma do seu nível neste horário") {
    super(message);
    this.name = "LevelNotAvailableError";
  }
}

type EnrollmentCounters = {
  confirmedCount: number;
  waitlistCount: number;
  capacity: number;
};

const MAX_SERIALIZATION_RETRIES = 3;

export async function withSerializableRetry<T>(
  run: () => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const isSerializationFailure =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034";

      if (!isSerializationFailure || attempt >= MAX_SERIALIZATION_RETRIES) {
        throw error;
      }
    }
  }
}

export function inSerializableTransaction<T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return withSerializableRetry(() =>
    prisma.$transaction(run, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    }),
  );
}

// Destinatários de push das inscrições — convidados (`userId` nulo) ficam de
// fora, não recebem notificação.
export function recipientsOf(
  enrollments: { id: number; userId: number | null }[],
): EnrollmentRecipient[] {
  return enrollments.flatMap(e =>
    e.userId === null ? [] : [{ enrollmentId: e.id, userId: e.userId }],
  );
}

export function totalCapacityOf(courts: { capacity: number }[]): number {
  return courts.reduce((sum, court) => sum + court.capacity, 0);
}

export function sideCapacityOfCourt(court: { capacity: number }): number {
  return Math.floor(court.capacity / 2);
}

async function getCounters(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
): Promise<EnrollmentCounters> {
  const [courts, confirmedCount, waitlistCount] = await Promise.all([
    tx.court.findMany({ where: { timeSlotId }, select: { capacity: true } }),
    tx.enrollment.count({ where: { timeSlotId, status: "CONFIRMED" } }),
    tx.enrollment.count({ where: { timeSlotId, status: "WAITLISTED" } }),
  ]);

  return { confirmedCount, waitlistCount, capacity: totalCapacityOf(courts) };
}

// Quem mudou de status, pra avisar depois do commit.
export type RebalanceOutcome = {
  promoted: EnrollmentRecipient[];
  demoted: EnrollmentRecipient[];
};

export type TurmaPlacement =
  | { status: "CONFIRMED"; courtId: number; classLevel: string }
  | { status: "WAITLISTED"; courtId: null; classLevel: string }
  | { status: "AWAITING_LEVEL"; courtId: null; classLevel: null };

// A 1ª turma do nível (pela numeração) com vaga no lado, ou `null`.
async function findTurmaWithRoom(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  classLevel: string,
  side: Side,
): Promise<number | null> {
  const courts = await tx.court.findMany({
    where: { timeSlotId, classLevel },
    orderBy: { id: "asc" },
  });
  for (const court of courts) {
    const taken = await tx.enrollment.count({
      where: { courtId: court.id, side, status: "CONFIRMED" },
    });
    if (taken < sideCapacityOfCourt(court)) return court.id;
  }
  return null;
}

/**
 * Onde entra uma inscrição nova (ou que estava aguardando nível): ver as
 * regras no topo do arquivo. Lança `LevelNotAvailableError` se o horário
 * não tem turma do nível.
 */
export async function placeInTurma(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  side: Side,
  level: string | null,
): Promise<TurmaPlacement> {
  if (level === null) {
    return { status: "AWAITING_LEVEL", courtId: null, classLevel: null };
  }
  const turmas = await tx.court.count({
    where: { timeSlotId, classLevel: level },
  });
  if (turmas === 0) throw new LevelNotAvailableError();

  const courtId = await findTurmaWithRoom(tx, timeSlotId, level, side);
  return courtId === null
    ? { status: "WAITLISTED", courtId: null, classLevel: level }
    : { status: "CONFIRMED", courtId, classLevel: level };
}

/**
 * Sobe da lista de espera de um nível, num lado, quantos couberem nas
 * turmas daquele nível — o mais antigo primeiro, sempre na 1ª turma com
 * vaga. Chamado sempre que abre vaga numa turma (cancelamento, remoção,
 * turma nova, capacidade maior, turma vazia que mudou de nível).
 */
export async function promoteWaitlist(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  classLevel: string,
  side: Side,
) {
  const promoted = [];
  const waitlist = await tx.enrollment.findMany({
    where: { timeSlotId, classLevel, side, status: "WAITLISTED" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  for (const next of waitlist) {
    const courtId = await findTurmaWithRoom(tx, timeSlotId, classLevel, side);
    if (courtId === null) break;
    await tx.enrollment.update({
      where: { id: next.id },
      data: { status: "CONFIRMED", courtId },
    });
    promoted.push(next);
  }
  return promoted;
}

// Os dois lados de um nível (turma nova, capacidade maior, mudança de
// nível de turma vazia).
export async function promoteWaitlistBothSides(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  classLevel: string,
) {
  const left = await promoteWaitlist(tx, timeSlotId, classLevel, "LEFT");
  const right = await promoteWaitlist(tx, timeSlotId, classLevel, "RIGHT");
  return [...left, ...right];
}

/**
 * Turma com menos vagas que confirmados: os **últimos a entrar** nela, no
 * lado que estourou, voltam pra lista de espera do nível (continuam na
 * frente de quem se inscreveu depois deles).
 */
export async function demoteTurmaOverflow(
  tx: Prisma.TransactionClient,
  court: { id: number; capacity: number },
) {
  const demoted = [];
  for (const side of ["LEFT", "RIGHT"] as const) {
    const confirmed = await tx.enrollment.findMany({
      where: { courtId: court.id, side, status: "CONFIRMED" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const overflow = confirmed.slice(sideCapacityOfCourt(court));
    if (overflow.length > 0) {
      await tx.enrollment.updateMany({
        where: { id: { in: overflow.map(e => e.id) } },
        data: { status: "WAITLISTED", courtId: null },
      });
      demoted.push(...overflow);
    }
  }
  return demoted;
}

/**
 * A pessoa acabou de ganhar um nível: as inscrições dela que estavam
 * "aguardando nível" entram na turma do nível (ou na espera dele), na ordem
 * em que foram feitas. Horário sem turma desse nível: continua aguardando
 * (o admin vê no card do horário). Devolve quem foi confirmado, pra avisar
 * depois do commit.
 */
export async function routeAwaitingEnrollments(
  tx: Prisma.TransactionClient,
  who: { userId: number } | { guestId: number },
  level: string,
) {
  const awaiting = await tx.enrollment.findMany({
    where: { ...who, status: "AWAITING_LEVEL" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { timeSlot: true },
  });
  const confirmed: {
    timeSlot: { date: Date; startTime: string; endTime: string };
    recipient: CourtAssignedRecipient;
  }[] = [];

  for (const enrollment of awaiting) {
    let placement: TurmaPlacement;
    try {
      placement = await placeInTurma(
        tx,
        enrollment.timeSlotId,
        enrollment.side,
        level,
      );
    } catch (error) {
      if (error instanceof LevelNotAvailableError) continue;
      throw error;
    }
    await tx.enrollment.update({
      where: { id: enrollment.id },
      data: placement,
    });
    if (placement.status === "CONFIRMED" && enrollment.userId !== null) {
      confirmed.push({
        timeSlot: enrollment.timeSlot,
        recipient: {
          enrollmentId: enrollment.id,
          userId: enrollment.userId,
          classLevel: placement.classLevel,
        },
      });
    }
  }
  return confirmed;
}

/**
 * Turma nova (ou que mudou de nível) num horário: quem estava "aguardando
 * nível" ali, mas já tem nível (foi classificado quando o horário não tinha
 * turma do nível dele), entra agora na turma ou na espera do nível.
 */
export async function routeAwaitingInTimeSlot(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  classLevel: string,
) {
  const awaiting = await tx.enrollment.findMany({
    where: {
      timeSlotId,
      status: "AWAITING_LEVEL",
      OR: [{ user: { level: classLevel } }, { guest: { level: classLevel } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const confirmed = [];
  for (const enrollment of awaiting) {
    const placement = await placeInTurma(
      tx,
      timeSlotId,
      enrollment.side,
      classLevel,
    );
    await tx.enrollment.update({
      where: { id: enrollment.id },
      data: placement,
    });
    if (placement.status === "CONFIRMED") confirmed.push(enrollment);
  }
  return confirmed;
}

// Avisa (depois do commit) quem saiu do "aguardando nível" direto pra turma.
export function notifyRouted(
  routed: Awaited<ReturnType<typeof routeAwaitingEnrollments>>,
) {
  for (const { timeSlot, recipient } of routed) {
    void notifyCourtAssigned(timeSlot, [recipient]);
  }
}

async function deleteAndPromoteNext(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  enrollment: {
    id: number;
    status: string;
    side: Side;
    classLevel: string | null;
  },
) {
  await tx.enrollment.delete({ where: { id: enrollment.id } });

  let promoted: EnrollmentRecipient[] = [];

  // Saiu um confirmado: abriu vaga numa turma do nível dele — sobe o
  // próximo da espera daquele nível e lado.
  if (enrollment.status === "CONFIRMED" && enrollment.classLevel !== null) {
    promoted = recipientsOf(
      await promoteWaitlist(
        tx,
        timeSlotId,
        enrollment.classLevel,
        enrollment.side,
      ),
    );
  }

  const counters = await getCounters(tx, timeSlotId);
  return { counters, promoted };
}

// Quem está sendo inscrito:
// - um usuário logado (o próprio aluno, ou alguém que o admin escolheu) —
//   entra no lado do perfil;
// - um convidado que já existe (`guestId`, escolhido pelo admin na busca) —
//   no lado dele, ou no `side` informado (que passa a ser o lado dele);
// - um convidado pelo nome: o admin criando um convidado novo (já pode vir
//   com o nível), ou o próprio convidado se inscrevendo sem conta. Nesse
//   caso `deviceTokenHash` é o código do aparelho: se já existe um convidado
//   com ele, é a mesma pessoa (nome e lado são atualizados); senão nasce um
//   convidado com esse código.
export type Enrollee =
  | { userId: number }
  | { guestId: number; side?: Side }
  | {
      guestName: string;
      side: Side;
      level?: string | null;
      deviceTokenHash?: string;
    };

type ResolvedEnrollee = {
  who: { userId: number } | { guestId: number };
  side: Side;
  level: string | null;
};

async function resolveEnrollee(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  enrollee: Enrollee,
): Promise<ResolvedEnrollee> {
  if ("userId" in enrollee) {
    const user = await tx.user.findUnique({ where: { id: enrollee.userId } });
    if (!user) throw new UserNotFoundError();
    if (!user.preferredSide) throw new PreferredSideMissingError();

    const existing = await tx.enrollment.findFirst({
      where: { timeSlotId, userId: user.id },
    });
    if (existing) throw new AlreadyEnrolledError();

    return {
      who: { userId: user.id },
      side: user.preferredSide,
      level: user.level,
    };
  }

  let guest;
  if ("guestId" in enrollee) {
    guest = await tx.guest.findUnique({ where: { id: enrollee.guestId } });
    if (!guest) throw new GuestNotFoundError();
    if (enrollee.side && enrollee.side !== guest.side) {
      guest = await tx.guest.update({
        where: { id: guest.id },
        data: { side: enrollee.side },
      });
    }
  } else {
    const known = enrollee.deviceTokenHash
      ? await tx.guest.findUnique({
          where: { deviceTokenHash: enrollee.deviceTokenHash },
        })
      : null;
    guest = known
      ? await tx.guest.update({
          where: { id: known.id },
          data: { name: enrollee.guestName, side: enrollee.side },
        })
      : await tx.guest.create({
          data: {
            name: enrollee.guestName,
            side: enrollee.side,
            level: enrollee.level ?? null,
            deviceTokenHash: enrollee.deviceTokenHash ?? null,
          },
        });
  }

  const existing = await tx.enrollment.findFirst({
    where: { timeSlotId, guestId: guest.id },
  });
  if (existing) throw new AlreadyEnrolledError();

  return { who: { guestId: guest.id }, side: guest.side, level: guest.level };
}

// Código secreto que o convidado sem conta guarda no aparelho: identifica o
// convidado na próxima inscrição e deixa ele cancelar. Só o hash vai pro
// banco: quem lê o banco não consegue se passar por ninguém.
export function createGuestDeviceToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashGuestDeviceToken(token) };
}

export function hashGuestDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function enrollInTimeSlot(timeSlotId: number, enrollee: Enrollee) {
  try {
    return await inSerializableTransaction(async tx => {
      await tx.timeSlot.findUniqueOrThrow({ where: { id: timeSlotId } });

      const { who, side, level } = await resolveEnrollee(
        tx,
        timeSlotId,
        enrollee,
      );

      // Na turma do nível, na espera dele, ou aguardando nível — ver
      // `placeInTurma` (horário sem turma do nível lança 409).
      const placement = await placeInTurma(tx, timeSlotId, side, level);

      const enrollment = await tx.enrollment.create({
        data: { timeSlotId, ...who, side, ...placement },
        include: {
          user: { select: { name: true } },
          guest: { select: { name: true } },
        },
      });

      const counters = await getCounters(tx, timeSlotId);

      return { enrollment, ...counters };
    });
  } catch (error) {
    // Clique duplo / duas abas: as duas tentativas passam pela checagem de
    // `existing` antes de qualquer uma commitar, e a segunda bate no índice
    // único (horário, usuário/convidado) — é o mesmo "já inscrito", não 500.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AlreadyEnrolledError();
    }
    throw error;
  }
}

// Auto-cancelamento: do aluno logado (acha a inscrição pela sessão, não por
// nome) ou do convidado sem conta (pelo hash do código do aparelho).
// Convidado criado pelo admin não tem código — só o admin remove.
export type CancelingEnrollee =
  { userId: number } | { guestDeviceTokenHash: string };

export async function cancelEnrollment(
  timeSlotId: number,
  canceling: CancelingEnrollee,
) {
  const { timeSlot, counters, promoted } = await inSerializableTransaction(
    async tx => {
      const timeSlot = await tx.timeSlot.findUniqueOrThrow({
        where: { id: timeSlotId },
      });

      if (isClassSessionLocked(timeSlot.date, timeSlot.lockAt)) {
        throw new TimeSlotLockedError();
      }

      const enrollment = await tx.enrollment.findFirst({
        where: {
          timeSlotId,
          ...("userId" in canceling
            ? { userId: canceling.userId }
            : { guest: { deviceTokenHash: canceling.guestDeviceTokenHash } }),
        },
      });

      if (!enrollment) {
        throw new EnrollmentNotFoundError();
      }

      const outcome = await deleteAndPromoteNext(tx, timeSlotId, enrollment);
      return { timeSlot, ...outcome };
    },
  );

  // Só depois do commit (e fora do retry, pra uma tentativa abortada não
  // avisar ninguém): quem subiu da espera fica sabendo.
  void notifyWaitlistPromotion(timeSlot, promoted);
  return counters;
}

export async function removeEnrollmentById(
  timeSlotId: number,
  enrollmentId: number,
) {
  const { timeSlot, removed, counters, promoted } =
    await inSerializableTransaction(async tx => {
      const timeSlot = await tx.timeSlot.findUniqueOrThrow({
        where: { id: timeSlotId },
      });

      const enrollment = await tx.enrollment.findFirst({
        where: { id: enrollmentId, timeSlotId },
      });

      if (!enrollment) {
        throw new EnrollmentNotFoundError();
      }

      const outcome = await deleteAndPromoteNext(tx, timeSlotId, enrollment);
      return { timeSlot, removed: enrollment, ...outcome };
    });

  const [removedRecipient] = recipientsOf([removed]);
  if (removedRecipient) {
    void notifyEnrollmentRemoved(timeSlot, removedRecipient);
  }
  void notifyWaitlistPromotion(timeSlot, promoted);
  return counters;
}

// Avisa quem subiu e quem desceu (depois do commit).
export function notifyRebalance(
  timeSlot: { date: Date; startTime: string; endTime: string },
  outcome: RebalanceOutcome,
) {
  void notifyWaitlistPromotion(timeSlot, outcome.promoted);
  void notifyWaitlistDemotion(timeSlot, outcome.demoted);
}
