import { aulaApi } from "./api";
import {
  ClassDraft,
  ClassDraftCourt,
  ClassDraftEnrollee,
  ClassDraftEnrolleePreview,
  ClassDraftTimeSlot,
  ClassLevel,
  ClassSessionSummary,
  CreateClassesForDayInput,
  TimeSlotInput,
} from "./types";

const DEFAULT_LEVELS: ClassLevel[] = ["Iniciante", "Intermediário", "Avançado"];

// Mesma capacidade fixa com que o backend cria cada turma (editável depois
// de postada) — o rascunho usa pra prever confirmado × lista de espera.
const DEFAULT_CAPACITY = 8;

const DRAFT_STORAGE_KEY = "7futevolei:class-draft";

const MIN_COURTS = 1;
const MAX_COURTS = 8;

function getClassesByDate(date: string) {
  return aulaApi.getClassesByDate(date);
}

function getClassById(id: number) {
  return aulaApi.getClassById(id);
}

function getClassAdminDetailById(id: number) {
  return aulaApi.getClassAdminDetailById(id);
}

function getClassDatesByMonth(month: string) {
  return aulaApi.getClassDatesByMonth(month);
}

function getNextAvailableDate() {
  return aulaApi.getNextAvailableDate();
}

function createClassesForDay(input: CreateClassesForDayInput) {
  return aulaApi.createClassesForDay(input);
}

function updateClass(
  id: number,
  changes: Partial<{
    startTime: string;
    endTime: string;
    classLevel: ClassLevel;
    capacity: number;
    lockAt: string | null;
  }>,
) {
  return aulaApi.updateClass(id, changes);
}

function deleteClass(id: number) {
  return aulaApi.deleteClass(id);
}

function getOpeningNotificationToday() {
  return aulaApi.getOpeningNotificationToday();
}

function notifyClassesOpened(date: string, force: boolean) {
  return aulaApi.notifyClassesOpened(date, force);
}

function buildDefaultTimeSlot(startTime = "06:00"): TimeSlotInput {
  return { startTime, levels: [...DEFAULT_LEVELS] };
}

function clampCourtsCount(count: number): number {
  return Math.min(MAX_COURTS, Math.max(MIN_COURTS, count));
}

function nextCourtLevel(currentCourtsCount: number): ClassLevel {
  return DEFAULT_LEVELS[currentCourtsCount] ?? "Iniciante";
}

function getSideCapacity(capacity: number): number {
  return Math.floor(capacity / 2);
}

function isClassFull(session: ClassSessionSummary): boolean {
  return session.confirmedCount >= session.capacity;
}

function groupClassesByTimeSlot(
  sessions: ClassSessionSummary[],
): [string, ClassSessionSummary[]][] {
  const byTime = new Map<string, ClassSessionSummary[]>();
  for (const session of sessions) {
    const key = `${session.startTime}-${session.endTime}`;
    if (!byTime.has(key)) byTime.set(key, []);
    byTime.get(key)!.push(session);
  }
  return Array.from(byTime.entries()).sort(([a], [b]) => a.localeCompare(b));
}

// --- Rascunho do dia (só neste navegador) ---

function newDraftCourtId(): string {
  return Math.random().toString(36).slice(2, 10);
}

// Dois blocos do formulário com o mesmo horário viram um horário só (com as
// quadras dos dois), e os horários ficam em ordem — no rascunho cada horário
// aparece uma vez, e é por ele que "adicionar turma" acha o bloco.
function buildClassDraft(
  date: string,
  timeSlots: TimeSlotInput[],
  lockAt: string | null,
): ClassDraft {
  let draft: ClassDraft = { date, lockAt, timeSlots: [] };
  for (const slot of timeSlots) {
    const courts = slot.levels.map(classLevel => ({
      id: newDraftCourtId(),
      classLevel,
      enrollees: [],
    }));
    const existing = draft.timeSlots.find(s => s.startTime === slot.startTime);
    draft = {
      ...draft,
      timeSlots: existing
        ? draft.timeSlots.map(s =>
            s === existing ? { ...s, courts: [...s.courts, ...courts] } : s,
          )
        : [...draft.timeSlots, { startTime: slot.startTime, courts }],
    };
  }
  draft.timeSlots.sort((a, b) => a.startTime.localeCompare(b.startTime));
  return draft;
}

// `localStorage` pode lançar (modo privado/bloqueado) ou ter um rascunho de
// uma versão antiga do app: nos dois casos é como se não houvesse rascunho.
function readClassDraft(): ClassDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ClassDraft;
    const isValid =
      typeof draft?.date === "string" &&
      Array.isArray(draft.timeSlots) &&
      draft.timeSlots.every(
        slot =>
          Array.isArray(slot?.courts) &&
          slot.courts.every(court => Array.isArray(court?.enrollees)),
      );
    if (!isValid) return null;
    // Rascunho salvo antes do fim do convidado: inscrição só pelo nome
    // (sem `userId`) não existe mais, sai do rascunho.
    return {
      ...draft,
      timeSlots: draft.timeSlots.map(slot => ({
        ...slot,
        courts: slot.courts.map(court => ({
          ...court,
          enrollees: court.enrollees.filter(e => "userId" in e),
        })),
      })),
    };
  } catch {
    return null;
  }
}

// Sem storage, o rascunho continua valendo enquanto a tela estiver aberta
// (o cache do react-query é a fonte da verdade) — só não sobrevive a um
// recarregamento.
function saveClassDraft(draft: ClassDraft): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // best-effort
  }
}

function clearClassDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // best-effort
  }
}

function updateDraftCourt(
  draft: ClassDraft,
  courtId: string,
  update: (court: ClassDraftCourt) => ClassDraftCourt,
): ClassDraft {
  return {
    ...draft,
    timeSlots: draft.timeSlots.map(slot => ({
      ...slot,
      courts: slot.courts.map(court =>
        court.id === courtId ? update(court) : court,
      ),
    })),
  };
}

function addEnrolleeToDraftCourt(
  draft: ClassDraft,
  courtId: string,
  enrollee: ClassDraftEnrollee,
): ClassDraft {
  return updateDraftCourt(draft, courtId, court => ({
    ...court,
    enrollees: [...court.enrollees, enrollee],
  }));
}

function removeEnrolleeFromDraftCourt(
  draft: ClassDraft,
  courtId: string,
  index: number,
): ClassDraft {
  return updateDraftCourt(draft, courtId, court => ({
    ...court,
    enrollees: court.enrollees.filter((_, i) => i !== index),
  }));
}

// Tira a turma do rascunho; um horário que fica sem turma some junto. O
// rascunho pode ficar vazio (sem turma) — o admin ainda pode adicionar.
function removeCourtFromDraft(draft: ClassDraft, courtId: string): ClassDraft {
  const timeSlots = draft.timeSlots
    .map(slot => ({
      ...slot,
      courts: slot.courts.filter(court => court.id !== courtId),
    }))
    .filter(slot => slot.courts.length > 0);
  return { ...draft, timeSlots };
}

function canAddCourtToDraftTimeSlot(slot: ClassDraftTimeSlot): boolean {
  return slot.courts.length < MAX_COURTS;
}

// Acrescenta uma turma (quadra) no horário `startTime`. Se o horário ainda
// não existe no rascunho, cria (mantendo os horários em ordem); se já está
// com o máximo de quadras, devolve o rascunho como estava.
function addCourtToDraft(
  draft: ClassDraft,
  startTime: string,
  classLevel: ClassLevel,
): ClassDraft {
  const court: ClassDraftCourt = {
    id: newDraftCourtId(),
    classLevel,
    enrollees: [],
  };
  const existing = draft.timeSlots.find(slot => slot.startTime === startTime);

  if (existing) {
    if (!canAddCourtToDraftTimeSlot(existing)) return draft;
    return {
      ...draft,
      timeSlots: draft.timeSlots.map(slot =>
        slot === existing ? { ...slot, courts: [...slot.courts, court] } : slot,
      ),
    };
  }

  return {
    ...draft,
    timeSlots: [...draft.timeSlots, { startTime, courts: [court] }].sort(
      (a, b) => a.startTime.localeCompare(b.startTime),
    ),
  };
}

function isUserInDraftCourt(court: ClassDraftCourt, userId: number): boolean {
  return court.enrollees.some(e => e.userId === userId);
}

function draftEnrolleeName(enrollee: ClassDraftEnrollee): string {
  return enrollee.name;
}

// Mesma regra do backend ao postar: na ordem do rascunho, confirmado até
// encher o lado, depois lista de espera daquele lado.
function previewDraftCourt(court: ClassDraftCourt): {
  capacity: number;
  confirmed: ClassDraftEnrolleePreview[];
  waitlist: ClassDraftEnrolleePreview[];
} {
  const sideCapacity = getSideCapacity(DEFAULT_CAPACITY);
  const confirmedBySide = { LEFT: 0, RIGHT: 0 };
  const confirmed: ClassDraftEnrolleePreview[] = [];
  const waitlist: ClassDraftEnrolleePreview[] = [];

  court.enrollees.forEach((enrollee, index) => {
    if (confirmedBySide[enrollee.side] < sideCapacity) {
      confirmedBySide[enrollee.side]++;
      confirmed.push({ enrollee, index });
    } else {
      waitlist.push({ enrollee, index });
    }
  });

  return { capacity: DEFAULT_CAPACITY, confirmed, waitlist };
}

function countDraftCourts(draft: ClassDraft): number {
  return draft.timeSlots.reduce((sum, slot) => sum + slot.courts.length, 0);
}

function buildCreateClassesInput(draft: ClassDraft): CreateClassesForDayInput {
  return {
    date: draft.date,
    lockAt: draft.lockAt ?? undefined,
    timeSlots: draft.timeSlots.map(slot => ({
      startTime: slot.startTime,
      courts: slot.courts.map(court => ({
        classLevel: court.classLevel,
        enrollees: court.enrollees.map(e => ({ userId: e.userId })),
      })),
    })),
  };
}

export const aulaService = {
  getClassesByDate,
  getClassById,
  getClassAdminDetailById,
  getClassDatesByMonth,
  getNextAvailableDate,
  createClassesForDay,
  updateClass,
  deleteClass,
  getOpeningNotificationToday,
  notifyClassesOpened,
  buildDefaultTimeSlot,
  clampCourtsCount,
  nextCourtLevel,
  getSideCapacity,
  isClassFull,
  groupClassesByTimeSlot,
  buildClassDraft,
  readClassDraft,
  saveClassDraft,
  clearClassDraft,
  addEnrolleeToDraftCourt,
  removeEnrolleeFromDraftCourt,
  removeCourtFromDraft,
  canAddCourtToDraftTimeSlot,
  addCourtToDraft,
  isUserInDraftCourt,
  draftEnrolleeName,
  previewDraftCourt,
  countDraftCourts,
  buildCreateClassesInput,
};
