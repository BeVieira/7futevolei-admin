import { aulaApi } from "./api";
import {
  CLASS_LEVELS,
  ClassDraft,
  ClassDraftCourt,
  ClassDraftEnrollee,
  ClassDraftEnrolleePreview,
  ClassDraftTimeSlot,
  ClassLevel,
  Court,
  CourtChanges,
  CourtLineup,
  CreateTimeSlotsForDayInput,
  TimeSlotChanges,
  TimeSlotInput,
  TimeSlotSummary,
} from "./types";

// Níveis das turmas que o formulário "Criar turmas" já traz em cada horário
// (uma de cada); turma a mais nasce Iniciante e o admin troca.
const DEFAULT_LEVELS: ClassLevel[] = ["Iniciante", "Intermediário", "Avançado"];

// Mesma capacidade fixa com que o backend cria cada turma (editável depois
// de postada) — o rascunho usa pra prever turma × lista de espera.
const DEFAULT_COURT_CAPACITY = 8;

const DRAFT_STORAGE_KEY = "7futevolei:class-draft";

const MIN_COURTS = 1;
const MAX_COURTS = 8;

function getTimeSlotsByDate(date: string) {
  return aulaApi.getTimeSlotsByDate(date);
}

function getTimeSlotById(id: number) {
  return aulaApi.getTimeSlotById(id);
}

function getTimeSlotAdminDetailById(id: number) {
  return aulaApi.getTimeSlotAdminDetailById(id);
}

function getClassDatesByMonth(month: string) {
  return aulaApi.getClassDatesByMonth(month);
}

function getNextAvailableDate() {
  return aulaApi.getNextAvailableDate();
}

function createTimeSlotsForDay(input: CreateTimeSlotsForDayInput) {
  return aulaApi.createTimeSlotsForDay(input);
}

function updateTimeSlot(id: number, changes: TimeSlotChanges) {
  return aulaApi.updateTimeSlot(id, changes);
}

function deleteTimeSlot(id: number) {
  return aulaApi.deleteTimeSlot(id);
}

function addCourtToTimeSlot(timeSlotId: number, classLevel: ClassLevel) {
  return aulaApi.addCourtToTimeSlot(timeSlotId, classLevel);
}

function updateCourt(courtId: number, changes: CourtChanges) {
  return aulaApi.updateCourt(courtId, changes);
}

function deleteCourt(courtId: number) {
  return aulaApi.deleteCourt(courtId);
}

function getOpeningNotificationToday() {
  return aulaApi.getOpeningNotificationToday();
}

function notifyClassesOpened(date: string, force: boolean) {
  return aulaApi.notifyClassesOpened(date, force);
}

// --- Níveis e turmas ---

function isClassLevel(value: unknown): value is ClassLevel {
  return CLASS_LEVELS.includes(value as ClassLevel);
}

function classLevelRank(level: ClassLevel): number {
  return CLASS_LEVELS.indexOf(level);
}

// O horário tem turma do nível do aluno? Sem nível passa (a inscrição fica
// aguardando nível). É o que o backend confere na inscrição.
function hasCourtForLevel(
  studentLevel: ClassLevel | null,
  courts: { classLevel: ClassLevel }[],
): boolean {
  return (
    studentLevel === null ||
    courts.some(court => court.classLevel === studentLevel)
  );
}

// Nome de cada turma do horário, por id: o nível, e um número só quando há
// mais de uma turma do mesmo nível ("Intermediário 1", "Intermediário 2",
// pela ordem das turmas). Pro aluno a turma é o nível — "quadra" é do admin.
function turmaLabelsOf(
  courts: { id: number; classLevel: ClassLevel }[],
): Map<number, string> {
  const sorted = [...courts].sort((a, b) => a.id - b.id);
  const totals = new Map<ClassLevel, number>();
  for (const court of sorted) {
    totals.set(court.classLevel, (totals.get(court.classLevel) ?? 0) + 1);
  }
  const seen = new Map<ClassLevel, number>();
  return new Map(
    sorted.map(court => {
      const index = (seen.get(court.classLevel) ?? 0) + 1;
      seen.set(court.classLevel, index);
      return [
        court.id,
        (totals.get(court.classLevel) ?? 0) > 1
          ? `${court.classLevel} ${index}`
          : court.classLevel,
      ];
    }),
  );
}

// "Iniciante · Intermediário · Avançado" — as turmas do horário, na ordem.
function describeTurmas(courts: { id: number; classLevel: ClassLevel }[]) {
  return [...turmaLabelsOf(courts).values()].join(" · ");
}

// Turmas por nível (Iniciante → Avançado; empate pela ordem das turmas) —
// a tela pública mostra assim pra cada um achar a sua turma.
function sortLineupsByLevel(lineups: CourtLineup[]): CourtLineup[] {
  return [...lineups].sort(
    (a, b) =>
      classLevelRank(a.classLevel) - classLevelRank(b.classLevel) ||
      a.courtId - b.courtId,
  );
}

// --- Vagas ---

type PlacementCourt = {
  id: number | string;
  classLevel: ClassLevel;
  capacity: number;
};

type Placement<C> =
  | { status: "CONFIRMED"; court: C }
  | { status: "WAITLISTED" }
  | { status: "AWAITING_LEVEL" }
  | { status: "NO_TURMA" };

// Mesma regra do backend (`placeInTurma`): com nível, a 1ª turma daquele
// nível com vaga no lado; sem vaga, espera do nível; sem turma do nível,
// não entra. Sem nível, aguardando nível. `taken(court)` = quantos
// confirmados já estão nela, no lado em questão.
function placeInTurma<C extends PlacementCourt>(
  courts: C[],
  level: ClassLevel | null,
  taken: (court: C) => number,
): Placement<C> {
  if (level === null) return { status: "AWAITING_LEVEL" };
  const turmas = courts.filter(c => c.classLevel === level);
  if (turmas.length === 0) return { status: "NO_TURMA" };
  const court = turmas.find(c => taken(c) < Math.floor(c.capacity / 2));
  return court ? { status: "CONFIRMED", court } : { status: "WAITLISTED" };
}

// Se alguém desse nível, nesse lado, entraria na lista de espera agora.
// Sem nível não entra em espera (fica aguardando nível); o convidado não
// sabe o próprio nível na tela — a dica é aproximada, o backend decide.
function isSideFullForLevel(
  slot: TimeSlotSummary,
  side: "LEFT" | "RIGHT",
  level: ClassLevel | null,
): boolean {
  const placement = placeInTurma(
    slot.lineups.map(lineup => ({ ...lineup, id: lineup.courtId })),
    level,
    lineup => (side === "LEFT" ? lineup.left : lineup.right).length,
  );
  return placement.status === "WAITLISTED";
}

// Vagas de um lado no horário: metade de cada turma, somadas.
function getSideCapacity(courts: Pick<Court, "capacity">[]): number {
  return courts.reduce((sum, court) => sum + Math.floor(court.capacity / 2), 0);
}

function isTimeSlotFull(slot: TimeSlotSummary): boolean {
  return slot.confirmedCount >= slot.capacity;
}

// --- Formulário "Criar turmas" ---

function buildDefaultTimeSlot(startTime = "06:00"): TimeSlotInput {
  return { startTime, levels: [...DEFAULT_LEVELS] };
}

function clampCourtsCount(count: number): number {
  return Math.min(MAX_COURTS, Math.max(MIN_COURTS, count));
}

// Nível da próxima turma acrescentada (segue a ordem padrão, depois
// Iniciante).
function nextCourtLevel(currentCourtsCount: number): ClassLevel {
  return DEFAULT_LEVELS[currentCourtsCount] ?? "Iniciante";
}

// --- Rascunho do dia (só neste navegador) ---

function newDraftCourtId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function newDraftCourt(classLevel: ClassLevel): ClassDraftCourt {
  return { id: newDraftCourtId(), classLevel };
}

function sortTimeSlots(timeSlots: ClassDraftTimeSlot[]): ClassDraftTimeSlot[] {
  return [...timeSlots].sort((a, b) => a.startTime.localeCompare(b.startTime));
}

// Dois blocos do formulário com o mesmo horário viram um horário só (com as
// quadras dos dois), e os horários ficam em ordem — no rascunho cada
// horário aparece uma vez (o backend também só aceita um por dia/início).
function buildClassDraft(
  date: string,
  blocks: TimeSlotInput[],
  lockAt: string | null,
): ClassDraft {
  const timeSlots: ClassDraftTimeSlot[] = [];
  for (const block of blocks) {
    const courts = block.levels.map(newDraftCourt);
    const existing = timeSlots.find(s => s.startTime === block.startTime);
    if (existing) {
      existing.courts = [...existing.courts, ...courts].slice(0, MAX_COURTS);
    } else {
      timeSlots.push({ startTime: block.startTime, courts, enrollees: [] });
    }
  }
  return { date, lockAt, timeSlots: sortTimeSlots(timeSlots) };
}

type LegacyDraftCourt = {
  id: string;
  classLevel: ClassLevel;
  enrollees: unknown[];
};

// Rascunho de antes da inscrição por horário: os inscritos ficavam em cada
// turma. Junta todos no horário, na ordem das turmas, sem repetir conta.
function migrateLegacyDraftTimeSlot(slot: {
  startTime: string;
  courts: LegacyDraftCourt[];
}): ClassDraftTimeSlot {
  const enrollees: ClassDraftEnrollee[] = [];
  const seenUsers = new Set<number>();
  for (const court of slot.courts) {
    for (const raw of court.enrollees) {
      const enrollee = raw as Record<string, unknown>;
      if (typeof enrollee.userId === "number") {
        if (seenUsers.has(enrollee.userId)) continue;
        seenUsers.add(enrollee.userId);
        enrollees.push({
          ...(enrollee as Omit<
            Extract<ClassDraftEnrollee, { userId: number }>,
            "level"
          >),
          level: null,
        });
      } else {
        enrollees.push(
          enrollee as Extract<ClassDraftEnrollee, { guestName: string }>,
        );
      }
    }
  }
  return {
    startTime: slot.startTime,
    courts: slot.courts.map(court => ({
      id: court.id,
      classLevel: court.classLevel,
    })),
    enrollees,
  };
}

// Turma de rascunho antigo sem nível ("a definir") vira Iniciante — hoje
// toda turma tem nível.
function withCourtLevels(slot: ClassDraftTimeSlot): ClassDraftTimeSlot {
  return {
    ...slot,
    courts: slot.courts.map(court =>
      isClassLevel(court.classLevel)
        ? court
        : { ...court, classLevel: "Iniciante" },
    ),
  };
}

// `localStorage` pode lançar (modo privado/bloqueado) ou ter um rascunho
// inválido: nos dois casos é como se não houvesse rascunho. Um rascunho do
// formato antigo (inscritos por quadra) é convertido.
function readClassDraft(): ClassDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ClassDraft;
    if (typeof draft?.date !== "string" || !Array.isArray(draft.timeSlots)) {
      return null;
    }
    const timeSlots: ClassDraftTimeSlot[] = [];
    for (const slot of draft.timeSlots) {
      if (typeof slot?.startTime !== "string" || !Array.isArray(slot.courts)) {
        return null;
      }
      if (Array.isArray(slot.enrollees)) {
        timeSlots.push(withCourtLevels(slot));
      } else if (
        slot.courts.every(court =>
          Array.isArray((court as unknown as LegacyDraftCourt).enrollees),
        )
      ) {
        timeSlots.push(
          migrateLegacyDraftTimeSlot(
            slot as unknown as {
              startTime: string;
              courts: LegacyDraftCourt[];
            },
          ),
        );
      } else {
        return null;
      }
    }
    return { ...draft, timeSlots };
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

function updateDraftTimeSlot(
  draft: ClassDraft,
  startTime: string,
  update: (slot: ClassDraftTimeSlot) => ClassDraftTimeSlot,
): ClassDraft {
  return {
    ...draft,
    timeSlots: draft.timeSlots.map(slot =>
      slot.startTime === startTime ? update(slot) : slot,
    ),
  };
}

function addEnrolleeToDraftTimeSlot(
  draft: ClassDraft,
  startTime: string,
  enrollee: ClassDraftEnrollee,
): ClassDraft {
  return updateDraftTimeSlot(draft, startTime, slot => ({
    ...slot,
    enrollees: [...slot.enrollees, enrollee],
  }));
}

function removeEnrolleeFromDraftTimeSlot(
  draft: ClassDraft,
  startTime: string,
  index: number,
): ClassDraft {
  return updateDraftTimeSlot(draft, startTime, slot => ({
    ...slot,
    enrollees: slot.enrollees.filter((_, i) => i !== index),
  }));
}

function canAddCourtToDraftTimeSlot(slot: ClassDraftTimeSlot): boolean {
  return slot.courts.length < MAX_COURTS;
}

// O horário fica com pelo menos uma turma — pra tirar tudo, remove o
// horário (`removeTimeSlotFromDraft`).
function canRemoveCourtFromDraftTimeSlot(slot: ClassDraftTimeSlot): boolean {
  return slot.courts.length > MIN_COURTS;
}

function addCourtToDraftTimeSlot(
  draft: ClassDraft,
  startTime: string,
): ClassDraft {
  return updateDraftTimeSlot(draft, startTime, slot =>
    canAddCourtToDraftTimeSlot(slot)
      ? {
          ...slot,
          courts: [
            ...slot.courts,
            newDraftCourt(nextCourtLevel(slot.courts.length)),
          ],
        }
      : slot,
  );
}

function setDraftCourtLevel(
  draft: ClassDraft,
  courtId: string,
  classLevel: ClassLevel,
): ClassDraft {
  return {
    ...draft,
    timeSlots: draft.timeSlots.map(slot => ({
      ...slot,
      courts: slot.courts.map(court =>
        court.id === courtId ? { ...court, classLevel } : court,
      ),
    })),
  };
}

function removeCourtFromDraft(draft: ClassDraft, courtId: string): ClassDraft {
  return {
    ...draft,
    timeSlots: draft.timeSlots.map(slot =>
      canRemoveCourtFromDraftTimeSlot(slot)
        ? { ...slot, courts: slot.courts.filter(court => court.id !== courtId) }
        : slot,
    ),
  };
}

// Horário novo no rascunho, com uma turma (Iniciante — o admin troca). Se o
// horário já existe, devolve o rascunho como estava.
function addTimeSlotToDraft(draft: ClassDraft, startTime: string): ClassDraft {
  if (draft.timeSlots.some(slot => slot.startTime === startTime)) return draft;
  return {
    ...draft,
    timeSlots: sortTimeSlots([
      ...draft.timeSlots,
      { startTime, courts: [newDraftCourt(nextCourtLevel(0))], enrollees: [] },
    ]),
  };
}

// Tira o horário (turmas e inscritos dele). O rascunho pode ficar vazio —
// o admin ainda pode adicionar.
function removeTimeSlotFromDraft(
  draft: ClassDraft,
  startTime: string,
): ClassDraft {
  return {
    ...draft,
    timeSlots: draft.timeSlots.filter(slot => slot.startTime !== startTime),
  };
}

// A mesma pessoa (conta ou convidado cadastrado) já está no horário?
// Convidado novo, só pelo nome, não tem como comparar.
function isEnrolleeInDraftTimeSlot(
  slot: ClassDraftTimeSlot,
  enrollee: ClassDraftEnrollee,
): boolean {
  return slot.enrollees.some(
    e =>
      ("userId" in e && "userId" in enrollee && e.userId === enrollee.userId) ||
      ("guestId" in e &&
        "guestId" in enrollee &&
        e.guestId === enrollee.guestId),
  );
}

function draftEnrolleeName(enrollee: ClassDraftEnrollee): string {
  return "guestName" in enrollee ? enrollee.guestName : enrollee.name;
}

function draftEnrolleeLevel(enrollee: ClassDraftEnrollee): ClassLevel | null {
  return "level" in enrollee ? (enrollee.level ?? null) : null;
}

function isDraftEnrolleeGuest(enrollee: ClassDraftEnrollee): boolean {
  return !("userId" in enrollee);
}

// Mesma regra do backend ao postar (`placeInTurma`), na ordem do rascunho:
// turma do nível, espera do nível ou aguardando nível. Quem tem nível e não
// tem turma do nível no horário vira um problema — o backend recusa postar.
function previewDraftTimeSlot(slot: ClassDraftTimeSlot): {
  capacity: number;
  confirmed: (ClassDraftEnrolleePreview & { courtId: string })[];
  waitlist: ClassDraftEnrolleePreview[];
  awaiting: ClassDraftEnrolleePreview[];
  problems: string[];
} {
  const courts = slot.courts.map(court => ({
    ...court,
    capacity: DEFAULT_COURT_CAPACITY,
  }));
  const taken = new Map<string, number>();
  const confirmed: (ClassDraftEnrolleePreview & { courtId: string })[] = [];
  const waitlist: ClassDraftEnrolleePreview[] = [];
  const awaiting: ClassDraftEnrolleePreview[] = [];
  const problems: string[] = [];

  slot.enrollees.forEach((enrollee, index) => {
    const side = enrollee.side;
    const level = draftEnrolleeLevel(enrollee);
    const placement = placeInTurma(
      courts,
      level,
      c => taken.get(`${c.id}-${side}`) ?? 0,
    );
    switch (placement.status) {
      case "CONFIRMED": {
        const key = `${placement.court.id}-${side}`;
        taken.set(key, (taken.get(key) ?? 0) + 1);
        confirmed.push({ enrollee, index, courtId: placement.court.id });
        break;
      }
      case "WAITLISTED":
        waitlist.push({ enrollee, index });
        break;
      case "AWAITING_LEVEL":
        awaiting.push({ enrollee, index });
        break;
      case "NO_TURMA":
        problems.push(
          `${draftEnrolleeName(enrollee)} é ${level} e não há turma ${level} neste horário.`,
        );
        break;
    }
  });

  return {
    capacity: courts.length * DEFAULT_COURT_CAPACITY,
    confirmed,
    waitlist,
    awaiting,
    problems,
  };
}

// Algum horário do rascunho tem inscrito sem turma do nível dele?
function draftHasProblems(draft: ClassDraft): boolean {
  return draft.timeSlots.some(
    slot => previewDraftTimeSlot(slot).problems.length > 0,
  );
}

function countDraftCourts(draft: ClassDraft): number {
  return draft.timeSlots.reduce((sum, slot) => sum + slot.courts.length, 0);
}

function countDraftEnrollees(draft: ClassDraft): number {
  return draft.timeSlots.reduce((sum, slot) => sum + slot.enrollees.length, 0);
}

function buildCreateTimeSlotsInput(
  draft: ClassDraft,
): CreateTimeSlotsForDayInput {
  return {
    date: draft.date,
    lockAt: draft.lockAt ?? undefined,
    timeSlots: draft.timeSlots.map(slot => ({
      startTime: slot.startTime,
      courts: slot.courts.map(court => ({ classLevel: court.classLevel })),
      enrollees: slot.enrollees.map(e =>
        "userId" in e
          ? { userId: e.userId }
          : "guestId" in e
            ? { guestId: e.guestId, side: e.side }
            : { guestName: e.guestName, side: e.side, level: e.level ?? null },
      ),
    })),
  };
}

export const aulaService = {
  getTimeSlotsByDate,
  getTimeSlotById,
  getTimeSlotAdminDetailById,
  getClassDatesByMonth,
  getNextAvailableDate,
  createTimeSlotsForDay,
  updateTimeSlot,
  deleteTimeSlot,
  addCourtToTimeSlot,
  updateCourt,
  deleteCourt,
  getOpeningNotificationToday,
  notifyClassesOpened,
  isClassLevel,
  hasCourtForLevel,
  turmaLabelsOf,
  describeTurmas,
  sortLineupsByLevel,
  getSideCapacity,
  isTimeSlotFull,
  isSideFullForLevel,
  buildDefaultTimeSlot,
  clampCourtsCount,
  nextCourtLevel,
  buildClassDraft,
  readClassDraft,
  saveClassDraft,
  clearClassDraft,
  addEnrolleeToDraftTimeSlot,
  removeEnrolleeFromDraftTimeSlot,
  canAddCourtToDraftTimeSlot,
  canRemoveCourtFromDraftTimeSlot,
  addCourtToDraftTimeSlot,
  setDraftCourtLevel,
  removeCourtFromDraft,
  addTimeSlotToDraft,
  removeTimeSlotFromDraft,
  isEnrolleeInDraftTimeSlot,
  draftEnrolleeName,
  draftEnrolleeLevel,
  isDraftEnrolleeGuest,
  previewDraftTimeSlot,
  draftHasProblems,
  countDraftCourts,
  countDraftEnrollees,
  buildCreateTimeSlotsInput,
  MAX_COURTS,
};
