import { Prisma, Side } from "@prisma/client";
import { prisma } from "./prisma";
import {
  LevelDto,
  levelSelect,
  levelsOpenTo,
  levelsThatCanUse,
  loadLevelRules,
} from "./levels";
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
//   sem nenhuma turma do nível no horário, recusa. Nível com
//   `canJoinLowerLevels` (Avançado A) também entra nas turmas dos níveis
//   mais fracos (`levelsOpenTo`): tenta a do próprio nível primeiro, depois
//   as de baixo; sem vaga em nenhuma, espera no próprio nível e sobe quando
//   abrir vaga numa turma de baixo cuja espera esteja vazia. Quando é o
//   admin quem inscreve, vale só a turma do próprio nível (e a fila dela);
// - sem nível: "aguardando nível" — não ocupa vaga até o admin classificar
//   a pessoa; aí entra na turma (ou na espera) como qualquer inscrição.
// `Enrollment.levelId` é o nível da **turma** em que a pessoa está confirmada
// e, na espera, o nível da pessoa na hora da inscrição: mudar o nível depois
// só vale pras próximas inscrições.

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

// Destinatários de push das inscrições.
export function recipientsOf(
  enrollments: { id: number; userId: number }[],
): EnrollmentRecipient[] {
  return enrollments.map(e => ({ enrollmentId: e.id, userId: e.userId }));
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
  | { status: "CONFIRMED"; courtId: number; levelId: number }
  | { status: "WAITLISTED"; courtId: null; levelId: number }
  | { status: "AWAITING_LEVEL"; courtId: null; levelId: null };

// A 1ª turma com vaga no lado, ou `null`: percorre os níveis na ordem dada
// (o primeiro com turma e vaga ganha) e, dentro do nível, a numeração.
async function findTurmaWithRoom(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  levelIds: number[],
  side: Side,
): Promise<{ id: number; levelId: number } | null> {
  for (const levelId of levelIds) {
    const courts = await tx.court.findMany({
      where: { timeSlotId, levelId },
      orderBy: { id: "asc" },
    });
    for (const court of courts) {
      const taken = await tx.enrollment.count({
        where: { courtId: court.id, side, status: "CONFIRMED" },
      });
      if (taken < sideCapacityOfCourt(court)) {
        return { id: court.id, levelId };
      }
    }
  }
  return null;
}

/**
 * Onde entra uma inscrição nova (ou que estava aguardando nível): ver as
 * regras no topo do arquivo. Lança `LevelNotAvailableError` se o horário
 * não tem nenhuma turma em que o nível da pessoa entre. `courtLevelId`: a
 * pessoa escolheu a turma (um dos níveis de `levelsOpenTo`).
 */
export async function placeInTurma(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  side: Side,
  levelId: number | null,
  courtLevelId?: number,
): Promise<TurmaPlacement> {
  if (levelId === null) {
    return { status: "AWAITING_LEVEL", courtId: null, levelId: null };
  }
  let openTo = levelsOpenTo(await loadLevelRules(tx), levelId);
  // Quem escolheu a turma (nível com `canJoinLowerLevels`) só tenta aquela e,
  // sem vaga, espera na fila dela.
  if (courtLevelId !== undefined) {
    if (!openTo.includes(courtLevelId)) throw new LevelNotAvailableError();
    openTo = [courtLevelId];
    levelId = courtLevelId;
  }
  const turmas = await tx.court.count({
    where: { timeSlotId, levelId: { in: openTo } },
  });
  if (turmas === 0) throw new LevelNotAvailableError();

  const court = await findTurmaWithRoom(tx, timeSlotId, openTo, side);
  return court === null
    ? { status: "WAITLISTED", courtId: null, levelId }
    : { status: "CONFIRMED", courtId: court.id, levelId: court.levelId };
}

/**
 * Sobe da lista de espera, num lado, quantos couberem nas turmas de um
 * nível — o mais antigo primeiro, sempre na 1ª turma com vaga. Primeiro a
 * espera do próprio nível; só se ela esvaziar sobem os de níveis mais fortes
 * com `canJoinLowerLevels` (que esperam no nível deles), também por ordem de
 * chegada. Chamado sempre que abre vaga numa turma (cancelamento, remoção,
 * turma nova, capacidade maior, turma vazia que mudou de nível).
 */
export async function promoteWaitlist(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  levelId: number,
  side: Side,
) {
  const promoted = [];
  const tiers = levelsThatCanUse(await loadLevelRules(tx), levelId);
  for (const tierLevelIds of [tiers.slice(0, 1), tiers.slice(1)]) {
    if (tierLevelIds.length === 0) continue;
    const waitlist = await tx.enrollment.findMany({
      where: {
        timeSlotId,
        levelId: { in: tierLevelIds },
        side,
        status: "WAITLISTED",
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    for (const next of waitlist) {
      const court = await findTurmaWithRoom(tx, timeSlotId, [levelId], side);
      if (court === null) return promoted;
      await tx.enrollment.update({
        where: { id: next.id },
        data: { status: "CONFIRMED", courtId: court.id, levelId },
      });
      promoted.push(next);
    }
  }
  return promoted;
}

// Os dois lados de um nível (turma nova, capacidade maior, mudança de
// nível de turma vazia).
export async function promoteWaitlistBothSides(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  levelId: number,
) {
  const left = await promoteWaitlist(tx, timeSlotId, levelId, "LEFT");
  const right = await promoteWaitlist(tx, timeSlotId, levelId, "RIGHT");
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
  who: { userId: number },
  level: LevelDto,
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
        level.id,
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
      // A turma pode ser de um nível mais fraco que o da pessoa.
      const classLevel =
        placement.levelId === level.id
          ? level.name
          : (
              await tx.level.findUniqueOrThrow({
                where: { id: placement.levelId },
              })
            ).name;
      confirmed.push({
        timeSlot: enrollment.timeSlot,
        recipient: {
          enrollmentId: enrollment.id,
          userId: enrollment.userId,
          classLevel,
        },
      });
    }
  }
  return confirmed;
}

/**
 * Turma nova (ou que mudou de nível) num horário: quem estava "aguardando
 * nível" ali, mas já tem nível (foi classificado quando o horário não tinha
 * turma em que o nível dele entre), entra agora na turma ou na espera.
 */
export async function routeAwaitingInTimeSlot(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  levelId: number,
) {
  const awaiting = await tx.enrollment.findMany({
    where: {
      timeSlotId,
      status: "AWAITING_LEVEL",
      user: {
        levelId: {
          in: levelsThatCanUse(await loadLevelRules(tx), levelId),
        },
      },
    },
    include: { user: { select: { levelId: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const confirmed = [];
  for (const enrollment of awaiting) {
    const placement = await placeInTurma(
      tx,
      timeSlotId,
      enrollment.side,
      enrollment.user.levelId,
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
    levelId: number | null;
  },
) {
  await tx.enrollment.delete({ where: { id: enrollment.id } });

  let promoted: EnrollmentRecipient[] = [];

  // Saiu um confirmado: abriu vaga numa turma do nível dele — sobe o
  // próximo da espera daquele nível e lado.
  if (enrollment.status === "CONFIRMED" && enrollment.levelId !== null) {
    promoted = recipientsOf(
      await promoteWaitlist(
        tx,
        timeSlotId,
        enrollment.levelId,
        enrollment.side,
      ),
    );
  }

  const counters = await getCounters(tx, timeSlotId);
  return { counters, promoted };
}

// Quem está sendo inscrito: sempre um usuário com conta (o próprio aluno, ou
// alguém que o admin escolheu). O lado é o `preferredSide` do perfil
// (escolhido uma vez). Não existe inscrição sem conta.
// `courtLevelId`: o nível da turma que a própria pessoa escolheu (só quem
// tem `canJoinLowerLevels` tem o que escolher); sem ele, vale a preferência
// automática de `placeInTurma`.
// `ownLevelOnly`: inscrição feita pelo admin. A pessoa entra na turma do
// próprio nível (ou na fila dela), nunca na 1ª turma de baixo com vaga.
export type Enrollee = {
  userId: number;
  courtLevelId?: number;
  ownLevelOnly?: boolean;
};

type ResolvedEnrollee = {
  who: { userId: number };
  side: Side;
  levelId: number | null;
};

async function resolveEnrollee(
  tx: Prisma.TransactionClient,
  timeSlotId: number,
  enrollee: Enrollee,
): Promise<ResolvedEnrollee> {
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
    levelId: user.levelId,
  };
}

export async function enrollInTimeSlot(timeSlotId: number, enrollee: Enrollee) {
  try {
    return await inSerializableTransaction(async tx => {
      await tx.timeSlot.findUniqueOrThrow({ where: { id: timeSlotId } });

      const { who, side, levelId } = await resolveEnrollee(
        tx,
        timeSlotId,
        enrollee,
      );

      // Na turma do nível, na espera dele, ou aguardando nível — ver
      // `placeInTurma` (horário sem turma do nível lança 409).
      const placement = await placeInTurma(
        tx,
        timeSlotId,
        side,
        levelId,
        enrollee.courtLevelId ??
          (enrollee.ownLevelOnly && levelId !== null ? levelId : undefined),
      );

      const enrollment = await tx.enrollment.create({
        data: { timeSlotId, ...who, side, ...placement },
        include: { user: { select: { name: true } }, level: levelSelect },
      });

      const counters = await getCounters(tx, timeSlotId);

      return { enrollment, ...counters };
    });
  } catch (error) {
    // Clique duplo / duas abas: as duas tentativas passam pela checagem de
    // `existing` antes de qualquer uma commitar, e a segunda bate no índice
    // único (horário, usuário) — é o mesmo "já inscrito", não 500.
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
// nome).
export type CancelingEnrollee = { userId: number };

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
          userId: canceling.userId,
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
