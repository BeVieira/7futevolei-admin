import { Request, Response } from "express";
import { Court, Enrollment, Prisma, Receipt } from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  LevelDto,
  LevelNotFoundError,
  levelSelect,
  serializeLevel,
} from "../lib/levels";
import {
  BRAZIL_UTC_OFFSET_HOURS,
  isClassSessionLocked,
} from "../lib/class-session-lock";
import {
  AlreadyEnrolledError,
  CancelingEnrollee,
  Enrollee,
  EnrollmentNotFoundError,
  LevelNotAvailableError,
  PreferredSideMissingError,
  TimeSlotLockedError,
  UserNotFoundError,
  cancelEnrollment,
  enrollInTimeSlot,
  removeEnrollmentById,
  totalCapacityOf,
} from "../lib/enrollment-service";
import {
  CourtNotEmptyError,
  LastCourtError,
  TimeSlotAlreadyExistsError,
  TooManyCourtsError,
  addCourtToTimeSlot,
  createTimeSlotsWithEnrollees,
  deleteCourt,
  deleteTimeSlotAndNotify,
  timeSlotWithEnrollments,
  updateCourt,
  updateTimeSlot,
} from "../lib/time-slot-service";
import {
  AlreadyNotifiedTodayError,
  NoUpcomingClassSessionsError,
  getLastOpeningNotificationToday,
  notifyClassesOpened,
} from "../lib/class-opening-notifications";
import { PushNotConfiguredError } from "../lib/push-service";
import {
  addCourtSchema,
  adminSingleEnrollSchema,
  selfEnrollSchema,
  bulkCreateSchema,
  notifyClassesOpenedSchema,
  updateCourtSchema,
  updateTimeSlotSchema,
} from "../schemas/time-slot.schema";

function addOneHour(startTime: string): string {
  const [hours, minutes] = startTime.split(":").map(Number);
  const totalMinutes = (hours * 60 + minutes + 60) % (24 * 60);
  const endHours = Math.floor(totalMinutes / 60);
  const endMinutes = totalMinutes % 60;
  return `${String(endHours).padStart(2, "0")}:${String(endMinutes).padStart(2, "0")}`;
}

function parseId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  return Number(value);
}

// `date` é salvo como meia-noite UTC representando o dia no Brasil (ver
// class-session-lock.ts), então "hoje" precisa ser calculado no fuso do
// Brasil, não em UTC puro — perto da meia-noite UTC os dois divergem.
function getTodayInBrazil(): Date {
  const nowInBrazil = new Date(
    Date.now() - BRAZIL_UTC_OFFSET_HOURS * 60 * 60 * 1000,
  );
  return new Date(
    Date.UTC(
      nowInBrazil.getUTCFullYear(),
      nowInBrazil.getUTCMonth(),
      nowInBrazil.getUTCDate(),
    ),
  );
}

function getCurrentTimeInBrazil(): string {
  const nowInBrazil = new Date(
    Date.now() - BRAZIL_UTC_OFFSET_HOURS * 60 * 60 * 1000,
  );
  const hours = String(nowInBrazil.getUTCHours()).padStart(2, "0");
  const minutes = String(nowInBrazil.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

// Erros de regra de negócio → status HTTP. Devolve `false` se o erro não é
// conhecido (o chamador relança e vira 500).
function respondWithKnownError(res: Response, error: unknown): boolean {
  if (
    error instanceof AlreadyEnrolledError ||
    error instanceof PreferredSideMissingError ||
    error instanceof LevelNotAvailableError ||
    error instanceof TimeSlotLockedError ||
    error instanceof TimeSlotAlreadyExistsError ||
    error instanceof LastCourtError ||
    error instanceof TooManyCourtsError ||
    error instanceof CourtNotEmptyError
  ) {
    res.status(409).json({ error: error.message });
    return true;
  }
  if (error instanceof LevelNotFoundError) {
    res.status(400).json({ error: error.message });
    return true;
  }
  if (
    error instanceof UserNotFoundError ||
    error instanceof EnrollmentNotFoundError
  ) {
    res.status(404).json({ error: error.message });
    return true;
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  ) {
    res.status(404).json({ error: "Not found" });
    return true;
  }
  return false;
}

// `level` é o nível da turma da inscrição (null = aguardando nível).
type EnrollmentWithNames = Enrollment & {
  user: { name: string };
  level: LevelDto | null;
};

type CourtWithLevel = Court & { level: LevelDto };

// Nome exibido: sempre o nome atual do usuário.
function displayNameOf(e: EnrollmentWithNames): string {
  return e.user.name;
}

function serializeCourt(court: CourtWithLevel) {
  return {
    id: court.id,
    classLevel: serializeLevel(court.level),
    capacity: court.capacity,
  };
}

type TimeSlotWithEnrollments<E extends EnrollmentWithNames> = {
  id: number;
  date: Date;
  startTime: string;
  endTime: string;
  lockAt: string | null;
  courts: CourtWithLevel[];
  enrollments: E[];
};

function serializeTimeSlotBase<E extends EnrollmentWithNames>(
  timeSlot: TimeSlotWithEnrollments<E>,
) {
  return {
    id: timeSlot.id,
    date: timeSlot.date,
    startTime: timeSlot.startTime,
    endTime: timeSlot.endTime,
    lockAt: timeSlot.lockAt,
    isLocked: isClassSessionLocked(timeSlot.date, timeSlot.lockAt),
    capacity: totalCapacityOf(timeSlot.courts),
    courts: timeSlot.courts.map(serializeCourt),
  };
}

// Visão pública da lista do dia: as turmas (nível + nomes por lado), a
// espera e quem aguarda nível — só nomes.
function serializeSummary(
  timeSlot: TimeSlotWithEnrollments<EnrollmentWithNames>,
) {
  const byStatus = (status: string) =>
    timeSlot.enrollments.filter(e => e.status === status);
  const confirmed = byStatus("CONFIRMED");
  const waitlisted = byStatus("WAITLISTED");

  return {
    ...serializeTimeSlotBase(timeSlot),
    confirmedCount: confirmed.length,
    waitlistCount: waitlisted.length,
    confirmedLeft: confirmed.filter(e => e.side === "LEFT").map(displayNameOf),
    confirmedRight: confirmed
      .filter(e => e.side === "RIGHT")
      .map(displayNameOf),
    waitlist: waitlisted.map(displayNameOf),
    awaiting: byStatus("AWAITING_LEVEL").map(displayNameOf),
    lineups: serializeLineups(timeSlot.courts, confirmed, waitlisted),
  };
}

// Cada turma do horário pra quem vai treinar ver com quem: o nível, os
// nomes de cada lado e quantos esperam vaga naquele nível (a espera é do
// nível, então turmas do mesmo nível mostram o mesmo número). Só nomes — o
// nível individual continua só na visão do admin; o da turma é público.
function serializeLineups(
  courts: CourtWithLevel[],
  confirmed: EnrollmentWithNames[],
  waitlisted: EnrollmentWithNames[],
) {
  const namesOf = (courtId: number, side: "LEFT" | "RIGHT") =>
    confirmed
      .filter(e => e.courtId === courtId && e.side === side)
      .map(displayNameOf);
  return [...courts]
    .sort((a, b) => a.id - b.id)
    .map(court => ({
      courtId: court.id,
      classLevel: serializeLevel(court.level),
      capacity: court.capacity,
      left: namesOf(court.id, "LEFT"),
      right: namesOf(court.id, "RIGHT"),
      waitlistCount: waitlisted.filter(e => e.levelId === court.levelId).length,
    }));
}

// Visão pública de uma inscrição no detalhe do horário: nome, lado e o
// nível da turma (pra agrupar a espera) — o nível
// da pessoa e os comprovantes ficam só na visão do admin.
function serializeEnrollmentForPublic(e: EnrollmentWithNames) {
  return {
    id: e.id,
    studentName: displayNameOf(e),
    side: e.side,
    classLevel: serializeLevel(e.level),
    createdAt: e.createdAt,
  };
}

type AdminEnrollmentRow = EnrollmentWithNames & {
  user: { name: string; level: LevelDto | null; isGuest: boolean };
  receipt: Receipt | null;
};

// `level` é o nível atual da pessoa; `classLevel`, o da turma em que a
// inscrição entrou.
function serializeEnrollmentForAdmin(e: AdminEnrollmentRow) {
  return {
    ...serializeEnrollmentForPublic(e),
    userId: e.userId,
    level: serializeLevel(e.user.level),
    isGuest: e.user.isGuest,
    courtId: e.courtId,
    receipt: e.receipt
      ? {
          id: e.receipt.id,
          filePath: e.receipt.filePath,
          status: e.receipt.status,
          adminComment: e.receipt.adminComment,
        }
      : null,
  };
}

function serializeDetail<E extends EnrollmentWithNames, Out>(
  timeSlot: TimeSlotWithEnrollments<E>,
  serializeEnrollment: (e: E) => Out,
) {
  const byStatus = (status: string) =>
    timeSlot.enrollments
      .filter(e => e.status === status)
      .map(serializeEnrollment);
  const confirmed = byStatus("CONFIRMED");
  const waitlist = byStatus("WAITLISTED");

  return {
    ...serializeTimeSlotBase(timeSlot),
    confirmedCount: confirmed.length,
    waitlistCount: waitlist.length,
    confirmed,
    waitlist,
    awaiting: byStatus("AWAITING_LEVEL"),
  };
}

// Posta o rascunho do admin: horários do dia + quadras + inscrições prévias,
// tudo numa transação (ver `createTimeSlotsWithEnrollees`).
export async function createTimeSlotsBulk(req: Request, res: Response) {
  const result = bulkCreateSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const { date, timeSlots, lockAt } = result.data;

  try {
    const created = await createTimeSlotsWithEnrollees(
      date,
      lockAt ?? null,
      timeSlots.map(slot => ({
        startTime: slot.startTime,
        endTime: addOneHour(slot.startTime),
        courts: slot.courts,
        enrollees: slot.enrollees,
      })),
    );

    res.status(201).json(created.map(serializeSummary));
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

export async function listTimeSlotDatesByMonth(req: Request, res: Response) {
  const monthParam = req.query.month;

  if (typeof monthParam !== "string" || !/^\d{4}-\d{2}$/.test(monthParam)) {
    res
      .status(400)
      .json({ error: "Query param 'month' is required in YYYY-MM format" });
    return;
  }

  const [year, month] = monthParam.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const timeSlots = await prisma.timeSlot.findMany({
    where: { date: { gte: start, lt: end } },
    select: { date: true },
    distinct: ["date"],
  });

  res.json({
    dates: timeSlots.map(slot => slot.date.toISOString().slice(0, 10)),
  });
}

export async function getNextAvailableDate(_req: Request, res: Response) {
  const today = getTodayInBrazil();
  const currentTime = getCurrentTimeInBrazil();

  const ongoingToday = await prisma.timeSlot.findFirst({
    where: { date: today, endTime: { gt: currentTime } },
    select: { date: true },
  });

  if (ongoingToday) {
    res.json({ date: today.toISOString().slice(0, 10) });
    return;
  }

  const nextSlot = await prisma.timeSlot.findFirst({
    where: { date: { gt: today } },
    orderBy: { date: "asc" },
    select: { date: true },
  });

  const date = (nextSlot?.date ?? today).toISOString().slice(0, 10);

  res.json({ date });
}

export async function listTimeSlots(req: Request, res: Response) {
  const dateParam = req.query.date;

  if (typeof dateParam !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    res
      .status(400)
      .json({ error: "Query param 'date' is required in YYYY-MM-DD format" });
    return;
  }

  const timeSlots = await prisma.timeSlot.findMany({
    where: { date: new Date(`${dateParam}T00:00:00.000Z`) },
    orderBy: { startTime: "asc" },
    include: timeSlotWithEnrollments,
  });

  res.json(timeSlots.map(serializeSummary));
}

// Detalhe público: nomes e lados, sem nível, comprovante nem ids de pessoa.
export async function getTimeSlotById(req: Request, res: Response) {
  const id = parseId(req.params.id);

  const timeSlot =
    id === null
      ? null
      : await prisma.timeSlot.findUnique({
          where: { id },
          include: timeSlotWithEnrollments,
        });

  if (!timeSlot) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  res.json(serializeDetail(timeSlot, serializeEnrollmentForPublic));
}

// Detalhe do admin (rota própria com `requireAdmin`): cada inscrição traz
// o nível, a quadra e o comprovante.
export async function getTimeSlotAdminDetail(req: Request, res: Response) {
  const id = parseId(req.params.id);

  const timeSlot =
    id === null
      ? null
      : await prisma.timeSlot.findUnique({
          where: { id },
          include: {
            courts: { orderBy: { id: "asc" }, include: { level: levelSelect } },
            enrollments: {
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              include: {
                receipt: true,
                level: levelSelect,
                user: {
                  select: { name: true, level: levelSelect, isGuest: true },
                },
              },
            },
          },
        });

  if (!timeSlot) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  res.json(serializeDetail(timeSlot, serializeEnrollmentForAdmin));
}

export async function updateTimeSlotHandler(req: Request, res: Response) {
  const id = parseId(req.params.id);

  if (id === null) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  const result = updateTimeSlotSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  try {
    res.json(await updateTimeSlot(id, result.data));
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

export async function deleteTimeSlotHandler(req: Request, res: Response) {
  const id = parseId(req.params.id);

  if (id === null) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  try {
    await deleteTimeSlotAndNotify(id);
    res.status(204).send();
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

export async function addCourtHandler(req: Request, res: Response) {
  const id = parseId(req.params.id);

  if (id === null) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  const result = addCourtSchema.safeParse(req.body ?? {});

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  try {
    const court = await addCourtToTimeSlot(id, result.data.levelId);
    res.status(201).json(serializeCourt(court));
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

export async function updateCourtHandler(req: Request, res: Response) {
  const id = parseId(req.params.courtId);

  if (id === null) {
    res.status(404).json({ error: "Court not found" });
    return;
  }

  const result = updateCourtSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  try {
    res.json(serializeCourt(await updateCourt(id, result.data)));
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

export async function deleteCourtHandler(req: Request, res: Response) {
  const id = parseId(req.params.courtId);

  if (id === null) {
    res.status(404).json({ error: "Court not found" });
    return;
  }

  try {
    await deleteCourt(id);
    res.status(204).send();
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

async function respondWithEnrollment(
  res: Response,
  timeSlotId: number,
  enrollee: Enrollee,
) {
  try {
    const { enrollment, ...counters } = await enrollInTimeSlot(
      timeSlotId,
      enrollee,
    );

    res.status(201).json({
      enrollment: {
        id: enrollment.id,
        timeSlotId: enrollment.timeSlotId,
        userId: enrollment.userId,
        studentName: displayNameOf(enrollment),
        side: enrollment.side,
        status: enrollment.status,
        classLevel: serializeLevel(enrollment.level),
        createdAt: enrollment.createdAt,
      },
      ...counters,
    });
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

// Aluno logado se inscrevendo: a identidade vem da sessão, nunca do payload.
export async function createEnrollment(req: Request, res: Response) {
  const id = parseId(req.params.id);

  if (id === null) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  const result = selfEnrollSchema.safeParse(req.body ?? {});

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  await respondWithEnrollment(res, id, {
    userId: res.locals.user.id,
    courtLevelId: result.data.courtLevelId,
  });
}

// Admin inscrevendo um usuário cadastrado — mesma regra de turma por nível que o aluno.
export async function adminCreateEnrollment(req: Request, res: Response) {
  const id = parseId(req.params.id);

  if (id === null) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  const result = adminSingleEnrollSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  await respondWithEnrollment(res, id, { ...result.data, ownLevelOnly: true });
}

export async function removeEnrollment(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const enrollmentId = parseId(req.params.enrollmentId);

  if (id === null || enrollmentId === null) {
    res.status(404).json({ error: "Enrollment not found" });
    return;
  }

  try {
    res.json(await removeEnrollmentById(id, enrollmentId));
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

export async function cancelMyEnrollment(req: Request, res: Response) {
  const id = parseId(req.params.id);

  if (id === null) {
    res.status(404).json({ error: "Time slot not found" });
    return;
  }

  await respondWithCancel(res, id, { userId: res.locals.user.id });
}

async function respondWithCancel(
  res: Response,
  timeSlotId: number,
  canceling: CancelingEnrollee,
) {
  try {
    res.json(await cancelEnrollment(timeSlotId, canceling));
  } catch (error) {
    if (respondWithKnownError(res, error)) return;
    throw error;
  }
}

function serializeOpeningNotification(notification: {
  classDate: Date;
  sentAt: Date;
  devicesNotified: number;
}) {
  return {
    classDate: notification.classDate.toISOString().slice(0, 10),
    sentAt: notification.sentAt,
    devicesNotified: notification.devicesNotified,
  };
}

export async function getOpeningNotificationToday(
  _req: Request,
  res: Response,
) {
  const last = await getLastOpeningNotificationToday();
  res.json({ lastSentToday: last ? serializeOpeningNotification(last) : null });
}

export async function notifyOpening(req: Request, res: Response) {
  const result = notifyClassesOpenedSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const { date, force } = result.data;

  try {
    const notification = await notifyClassesOpened(
      new Date(`${date}T00:00:00.000Z`),
      { force },
    );
    res.json(serializeOpeningNotification(notification));
  } catch (error) {
    if (error instanceof AlreadyNotifiedTodayError) {
      res.status(409).json({
        error: error.message,
        lastSentToday: serializeOpeningNotification(error.lastNotification),
      });
      return;
    }
    if (error instanceof NoUpcomingClassSessionsError) {
      res.status(422).json({ error: error.message });
      return;
    }
    if (error instanceof PushNotConfiguredError) {
      res.status(503).json({ error: error.message });
      return;
    }
    throw error;
  }
}
