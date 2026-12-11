import { Prisma, Side } from "@prisma/client";
import { prisma } from "./prisma";
import { isClassSessionLocked } from "./class-session-lock";
import {
  EnrollmentRecipient,
  notifyClassSessionDeleted,
  notifyEnrollmentRemoved,
  notifyWaitlistDemotion,
  notifyWaitlistPromotion,
} from "./enrollment-notifications";

export class EnrollmentNotFoundError extends Error {
  constructor(message = "Enrollment not found") {
    super(message);
    this.name = "EnrollmentNotFoundError";
  }
}

export class ClassSessionLockedError extends Error {
  constructor(
    message = "A lista de inscritos está trancada, não é mais possível cancelar",
  ) {
    super(message);
    this.name = "ClassSessionLockedError";
  }
}

export class AlreadyEnrolledError extends Error {
  constructor(message = "Aluno já inscrito nesta turma") {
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

type EnrollmentCounters = {
  confirmedCount: number;
  waitlistCount: number;
  capacity: number;
};

const MAX_SERIALIZATION_RETRIES = 3;

async function withSerializableRetry<T>(run: () => Promise<T>): Promise<T> {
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

// Destinatários de push das inscrições.
function recipientsOf(
  enrollments: { id: number; userId: number }[],
): EnrollmentRecipient[] {
  return enrollments.map(e => ({ enrollmentId: e.id, userId: e.userId }));
}

function sideCapacityOf(capacity: number): number {
  return Math.floor(capacity / 2);
}

async function getCounters(
  tx: Prisma.TransactionClient,
  classSessionId: number,
  capacity: number,
): Promise<EnrollmentCounters> {
  const [confirmedCount, waitlistCount] = await Promise.all([
    tx.enrollment.count({ where: { classSessionId, status: "CONFIRMED" } }),
    tx.enrollment.count({ where: { classSessionId, status: "WAITLISTED" } }),
  ]);

  return { confirmedCount, waitlistCount, capacity };
}

// Quem mudou de status num reencaixe, pra avisar depois do commit.
type RebalanceOutcome = {
  promoted: EnrollmentRecipient[];
  demoted: EnrollmentRecipient[];
};

async function rebalanceSide(
  tx: Prisma.TransactionClient,
  classSessionId: number,
  side: Side,
  sideCapacity: number,
): Promise<RebalanceOutcome> {
  const confirmed = await tx.enrollment.findMany({
    where: { classSessionId, side, status: "CONFIRMED" },
    orderBy: { createdAt: "asc" },
  });

  if (confirmed.length > sideCapacity) {
    const toWaitlist = confirmed.slice(sideCapacity);
    await tx.enrollment.updateMany({
      where: { id: { in: toWaitlist.map(e => e.id) } },
      data: { status: "WAITLISTED" },
    });
    return { promoted: [], demoted: recipientsOf(toWaitlist) };
  }

  const openSlots = sideCapacity - confirmed.length;
  if (openSlots <= 0) return { promoted: [], demoted: [] };

  const toPromote = await tx.enrollment.findMany({
    where: { classSessionId, side, status: "WAITLISTED" },
    orderBy: { createdAt: "asc" },
    take: openSlots,
  });

  if (toPromote.length > 0) {
    await tx.enrollment.updateMany({
      where: { id: { in: toPromote.map(e => e.id) } },
      data: { status: "CONFIRMED" },
    });
  }

  return { promoted: recipientsOf(toPromote), demoted: [] };
}

/**
 * Reencaixa confirmados/lista de espera de cada lado após a capacidade da
 * aula mudar: libera vaga → promove os mais antigos da espera; reduz vaga →
 * os últimos confirmados a entrar voltam para a espera.
 */
async function rebalanceEnrollments(
  tx: Prisma.TransactionClient,
  classSessionId: number,
  capacity: number,
): Promise<RebalanceOutcome> {
  const sideCapacity = sideCapacityOf(capacity);
  const sides = await Promise.all([
    rebalanceSide(tx, classSessionId, "LEFT", sideCapacity),
    rebalanceSide(tx, classSessionId, "RIGHT", sideCapacity),
  ]);
  return {
    promoted: sides.flatMap(side => side.promoted),
    demoted: sides.flatMap(side => side.demoted),
  };
}

async function deleteAndPromoteNext(
  tx: Prisma.TransactionClient,
  classSession: { id: number; capacity: number },
  enrollment: { id: number; status: string; side: Side },
): Promise<{
  counters: EnrollmentCounters;
  promoted: EnrollmentRecipient[];
}> {
  await tx.enrollment.delete({ where: { id: enrollment.id } });
  let promoted: EnrollmentRecipient[] = [];

  if (enrollment.status === "CONFIRMED") {
    const nextInLine = await tx.enrollment.findFirst({
      where: {
        classSessionId: classSession.id,
        status: "WAITLISTED",
        side: enrollment.side,
      },
      orderBy: { createdAt: "asc" },
    });

    if (nextInLine) {
      await tx.enrollment.update({
        where: { id: nextInLine.id },
        data: { status: "CONFIRMED" },
      });
      promoted = recipientsOf([nextInLine]);
    }
  }

  const counters = await getCounters(
    tx,
    classSession.id,
    classSession.capacity,
  );
  return { counters, promoted };
}

// Quem está sendo inscrito: sempre um usuário com conta (o próprio aluno, ou
// alguém que o admin escolheu). O lado é o `preferredSide` do perfil
// (escolhido uma vez). Não existe inscrição sem conta.
export type Enrollee = { userId: number };

export async function enrollStudent(classSessionId: number, enrollee: Enrollee) {
  try {
    return await enrollStudentInTransaction(classSessionId, enrollee);
  } catch (error) {
    // Clique duplo / duas abas: as duas tentativas passam pela checagem de
    // `existing` antes de qualquer uma commitar, e a segunda bate no índice
    // único (classSessionId, userId) — é o mesmo "já inscrito", não um 500.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AlreadyEnrolledError();
    }
    throw error;
  }
}

function enrollStudentInTransaction(
  classSessionId: number,
  enrollee: Enrollee,
) {
  return withSerializableRetry(() =>
    prisma.$transaction(
      async tx => {
        const classSession = await tx.classSession.findUniqueOrThrow({
          where: { id: classSessionId },
        });

        const user = await tx.user.findUnique({
          where: { id: enrollee.userId },
        });
        if (!user) {
          throw new UserNotFoundError();
        }
        if (!user.preferredSide) {
          throw new PreferredSideMissingError();
        }
        const side: Side = user.preferredSide;

        const existing = await tx.enrollment.findFirst({
          where: { classSessionId, userId: user.id },
        });
        if (existing) {
          throw new AlreadyEnrolledError();
        }

        const confirmedSideCount = await tx.enrollment.count({
          where: { classSessionId, side, status: "CONFIRMED" },
        });

        const status =
          confirmedSideCount < sideCapacityOf(classSession.capacity)
            ? "CONFIRMED"
            : "WAITLISTED";

        const enrollment = await tx.enrollment.create({
          data: { classSessionId, userId: user.id, side, status },
        });

        const counters = await getCounters(
          tx,
          classSessionId,
          classSession.capacity,
        );

        return { enrollment, ...counters };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

// Auto-cancelamento: do aluno logado (acha a inscrição pela sessão, não por
// nome).
export type CancelingEnrollee = { userId: number };

export async function cancelEnrollment(
  classSessionId: number,
  canceling: CancelingEnrollee,
) {
  const { classSession, counters, promoted } = await withSerializableRetry(() =>
    prisma.$transaction(
      async tx => {
        const classSession = await tx.classSession.findUniqueOrThrow({
          where: { id: classSessionId },
        });

        if (isClassSessionLocked(classSession.date, classSession.lockAt)) {
          throw new ClassSessionLockedError();
        }

        const enrollment = await tx.enrollment.findFirst({
          where: { classSessionId, ...canceling },
        });

        if (!enrollment) {
          throw new EnrollmentNotFoundError();
        }

        const outcome = await deleteAndPromoteNext(
          tx,
          classSession,
          enrollment,
        );
        return { classSession, ...outcome };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );

  // Só depois do commit (e fora do retry, pra uma tentativa abortada não
  // avisar ninguém): quem subiu da espera fica sabendo.
  void notifyWaitlistPromotion(classSession, promoted);
  return counters;
}

export async function removeEnrollmentById(
  classSessionId: number,
  enrollmentId: number,
) {
  const { classSession, removed, counters, promoted } =
    await withSerializableRetry(() =>
      prisma.$transaction(
        async tx => {
          const classSession = await tx.classSession.findUniqueOrThrow({
            where: { id: classSessionId },
          });

          const enrollment = await tx.enrollment.findFirst({
            where: { id: enrollmentId, classSessionId },
          });

          if (!enrollment) {
            throw new EnrollmentNotFoundError();
          }

          const outcome = await deleteAndPromoteNext(
            tx,
            classSession,
            enrollment,
          );
          return { classSession, removed: enrollment, ...outcome };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

  const [removedRecipient] = recipientsOf([removed]);
  if (removedRecipient) {
    void notifyEnrollmentRemoved(classSession, removedRecipient);
  }
  void notifyWaitlistPromotion(classSession, promoted);
  return counters;
}

export async function updateClassSessionWithRebalance(
  classSessionId: number,
  data: Prisma.ClassSessionUpdateInput,
) {
  const { classSession, promoted, demoted } = await withSerializableRetry(() =>
    prisma.$transaction(
      async tx => {
        const classSession = await tx.classSession.update({
          where: { id: classSessionId },
          data,
        });

        const outcome = await rebalanceEnrollments(
          tx,
          classSession.id,
          classSession.capacity,
        );

        return { classSession, ...outcome };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );

  // Aumento de capacidade promove da espera; redução devolve os últimos
  // confirmados pra espera — os dois lados são avisados. Usa a turma já
  // atualizada, então a data/horário do texto é a nova, se o admin também
  // mudou o horário.
  void notifyWaitlistPromotion(classSession, promoted);
  void notifyWaitlistDemotion(classSession, demoted);
  return classSession;
}

// Exclui a turma (cascade nas inscrições) e avisa quem estava inscrito —
// confirmado ou na espera. Os `userId` são lidos na mesma transação do
// delete, antes dele, pra não perder quem se inscreveu no meio do caminho.
export async function deleteClassSessionAndNotify(classSessionId: number) {
  const { classSession, recipients } = await withSerializableRetry(() =>
    prisma.$transaction(
      async tx => {
        const classSession = await tx.classSession.findUniqueOrThrow({
          where: { id: classSessionId },
          include: { enrollments: { select: { id: true, userId: true } } },
        });

        await tx.classSession.delete({ where: { id: classSessionId } });

        return {
          classSession,
          recipients: recipientsOf(classSession.enrollments),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );

  void notifyClassSessionDeleted(classSession, recipients);
}

// Uma turma nova vinda do rascunho do admin, com as inscrições já na ordem
// em que entram. `AdminEnrollee` é o mesmo "quem" da inscrição pelo admin
// (sempre um usuário cadastrado).
export type AdminEnrollee = { userId: number };

export type NewClassSessionWithEnrollees = {
  date: Date;
  startTime: string;
  endTime: string;
  classLevel: string;
  capacity: number;
  lockAt: string | null;
  enrollees: AdminEnrollee[];
};

/**
 * Posta o rascunho do admin: cria todas as turmas e as inscrições prévias
 * numa transação só — ou entra tudo, ou nada (um aluno sem lado no perfil
 * derruba o lote inteiro, sem deixar turma pela metade visível pros
 * alunos). Dentro de cada turma, as inscrições seguem a mesma regra da
 * inscrição avulsa: confirmado até encher o lado, depois lista de espera, e
 * o lado de usuário cadastrado é o `preferredSide` atual do perfil (não o
 * que estava no rascunho). O `createdAt` é escalonado de 1 ms em 1 ms pra
 * fila FIFO da espera respeitar a ordem do rascunho — sem isso todas as
 * linhas teriam o mesmo instante e a ordem de promoção ficaria indefinida.
 */
export async function createClassSessionsWithEnrollees(
  sessions: NewClassSessionWithEnrollees[],
) {
  return withSerializableRetry(() =>
    prisma.$transaction(
      async tx => {
        const userIds = [
          ...new Set(
            sessions.flatMap(s =>
              s.enrollees.map(e => e.userId),
            ),
          ),
        ];
        const users = await tx.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, preferredSide: true },
        });
        const usersById = new Map(users.map(u => [u.id, u]));

        for (const userId of userIds) {
          const user = usersById.get(userId);
          if (!user) {
            throw new UserNotFoundError();
          }
          if (!user.preferredSide) {
            throw new PreferredSideMissingError(
              `${user.name} ainda não escolheu o lado no perfil`,
            );
          }
        }

        for (const session of sessions) {
          const seen = new Set<number>();
          for (const enrollee of session.enrollees) {
            if (seen.has(enrollee.userId)) {
              throw new AlreadyEnrolledError(
                `${usersById.get(enrollee.userId)!.name} está duas vezes na mesma turma`,
              );
            }
            seen.add(enrollee.userId);
          }
        }

        const baseTime = Date.now();
        let sequence = 0;
        const created = [];

        for (const { enrollees, ...data } of sessions) {
          const classSession = await tx.classSession.create({ data });
          const sideCapacity = sideCapacityOf(classSession.capacity);
          const confirmedBySide: Record<Side, number> = { LEFT: 0, RIGHT: 0 };

          const rows = enrollees.map(enrollee => {
            const side = usersById.get(enrollee.userId)!.preferredSide!;
            const status =
              confirmedBySide[side] < sideCapacity ? "CONFIRMED" : "WAITLISTED";
            if (status === "CONFIRMED") confirmedBySide[side]++;

            return {
              classSessionId: classSession.id,
              userId: enrollee.userId,
              side,
              status,
              createdAt: new Date(baseTime + sequence++),
            } as const;
          });

          if (rows.length > 0) {
            await tx.enrollment.createMany({ data: rows });
          }

          created.push(
            await tx.classSession.findUniqueOrThrow({
              where: { id: classSession.id },
              include: {
                enrollments: {
                  include: { user: { select: { name: true } } },
                  orderBy: { createdAt: "asc" },
                },
              },
            }),
          );
        }

        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}
