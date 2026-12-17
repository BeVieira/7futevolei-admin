import { Level } from "@domain/level/types";
import { levelService } from "@domain/level/service";
import { aulaApi } from "./api";
import {
  ClassDraft,
  ClassDraftCourt,
  ClassDraftEnrollee,
  ClassDraftEnrolleePreview,
  ClassDraftTimeSlot,
  Court,
  CourtChanges,
  CourtLineup,
  CreateTimeSlotsForDayInput,
  TimeSlotChanges,
  TimeSlotInput,
  TimeSlotSummary,
} from "./types";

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

function addCourtToTimeSlot(timeSlotId: number, levelId: number) {
  return aulaApi.addCourtToTimeSlot(timeSlotId, levelId);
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

// O horário tem turma em que o nível do aluno entra (a do nível dele ou, pra
// quem pode, a de um nível mais fraco)? Sem nível passa (a inscrição fica
// aguardando nível). É o que o backend confere na inscrição.
function hasCourtForLevel(
  studentLevel: Level | null,
  courts: { classLevel: Level }[],
): boolean {
  return (
    studentLevel === null ||
    courts.some(court =>
      levelService.canUseCourtOfLevel(studentLevel, court.classLevel),
    )
  );
}

// Níveis de turma do horário em que o aluno entra, do mais fraco pro mais
// forte. Só quem tem mais de um (nível com `canJoinLowerLevels`) escolhe.
function courtLevelsOpenTo(
  courts: { classLevel: Level }[],
  studentLevel: Level | null,
): Level[] {
  const byId = new Map<number, Level>();
  for (const court of courts) {
    if (levelService.canUseCourtOfLevel(studentLevel, court.classLevel)) {
      byId.set(court.classLevel.id, court.classLevel);
    }
  }
  return [...byId.values()].sort((a, b) => a.position - b.position);
}

// A turma que já vem marcada na escolha: a que o sistema escolheria (a
// primeira com vaga no lado, do próprio nível pra baixo); sem vaga em
// nenhuma, a do próprio nível, ou a mais forte que ele usa.
function defaultCourtLevel(
  slot: TimeSlotSummary,
  side: "LEFT" | "RIGHT" | null,
  studentLevel: Level | null,
): Level | null {
  const options = courtLevelsOpenTo(slot.lineups, studentLevel);
  if (studentLevel === null || options.length === 0) return null;
  if (side !== null) {
    const preferred = [...options].sort(
      (a, b) =>
        levelService.courtPreference(studentLevel, a) -
        levelService.courtPreference(studentLevel, b),
    );
    const withRoom = preferred.find(
      level => !isSideFullForLevel(slot, side, studentLevel, level),
    );
    if (withRoom) return withRoom;
  }
  return (
    options.find(level => levelService.isSameLevel(level, studentLevel)) ??
    options[options.length - 1]
  );
}

// Nome de cada turma do horário, por id: o nível. Pro aluno a turma é o
// nível — "quadra" é do admin. Duas turmas do mesmo nível levam o mesmo nome.
function turmaLabelsOf(
  courts: { id: number; classLevel: Level }[],
): Map<number, string> {
  return new Map(courts.map(court => [court.id, court.classLevel.name]));
}

// "Iniciante · Intermediário · Avançado A" — as turmas do horário, na ordem.
function describeTurmas(courts: { id: number; classLevel: Level }[]) {
  return [...turmaLabelsOf(courts).values()].join(" · ");
}

// Turmas por nível (do mais fraco pro mais forte, na ordem de `levels`;
// empate pela ordem das turmas) — a tela pública mostra assim pra cada um
// achar a sua turma.
function sortLineupsByLevel(
  lineups: CourtLineup[],
  levels: Level[],
): CourtLineup[] {
  return [...lineups].sort(
    (a, b) =>
      levelService.levelRank(levels, a.classLevel) -
        levelService.levelRank(levels, b.classLevel) || a.courtId - b.courtId,
  );
}

// --- Vagas ---

type PlacementCourt = {
  id: number | string;
  classLevel: Level;
  capacity: number;
};

type Placement<C> =
  | { status: "CONFIRMED"; court: C }
  | { status: "WAITLISTED" }
  | { status: "AWAITING_LEVEL" }
  | { status: "NO_TURMA" };

// Mesma regra do backend (`placeInTurma`): com nível, a 1ª turma com vaga no
// lado entre as que o nível dele usa (a do próprio nível antes das de nível
// mais fraco); sem vaga, espera do nível; sem turma nenhuma, não entra. Sem nível, aguardando nível. `taken(court)` = quantos
// confirmados já estão nela, no lado em questão.
function placeInTurma<C extends PlacementCourt>(
  courts: C[],
  level: Level | null,
  taken: (court: C) => number,
): Placement<C> {
  if (level === null) return { status: "AWAITING_LEVEL" };
  const turmas = courts
    .filter(c => levelService.canUseCourtOfLevel(level, c.classLevel))
    .sort(
      (a, b) =>
        levelService.courtPreference(level, a.classLevel) -
        levelService.courtPreference(level, b.classLevel),
    );
  if (turmas.length === 0) return { status: "NO_TURMA" };
  const court = turmas.find(c => taken(c) < Math.floor(c.capacity / 2));
  return court ? { status: "CONFIRMED", court } : { status: "WAITLISTED" };
}

// Se alguém desse nível, nesse lado, entraria na lista de espera agora.
// Sem nível não entra em espera (fica aguardando nível); quem não está
// logado não tem nível na tela — a dica é aproximada, o backend decide.
function isSideFullForLevel(
  slot: TimeSlotSummary,
  side: "LEFT" | "RIGHT",
  level: Level | null,
  // Turma escolhida: só as dela contam, e a espera é a da turma.
  courtLevel: Level | null = null,
): boolean {
  const lineups = slot.lineups
    .filter(
      lineup =>
        courtLevel === null ||
        levelService.isSameLevel(lineup.classLevel, courtLevel),
    )
    .map(lineup => ({ ...lineup, id: lineup.courtId }));
  const placement = placeInTurma(
    lineups,
    courtLevel ?? level,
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

// Um horário com uma turma de cada nível, na ordem de `levels`.
function buildDefaultTimeSlot(
  levels: Level[],
  startTime = "06:00",
): TimeSlotInput {
  return { startTime, levels: [...levels] };
}

function clampCourtsCount(count: number): number {
  return Math.min(MAX_COURTS, Math.max(MIN_COURTS, count));
}

// Nível da próxima turma acrescentada: segue a ordem dos níveis, e passado
// o último volta pro primeiro (o mais fraco). `null` se a lista de níveis
// ainda não carregou.
function nextCourtLevel(
  levels: Level[],
  currentCourtsCount: number,
): Level | null {
  return levels[currentCourtsCount] ?? levels[0] ?? null;
}

// --- Rascunho do dia (só neste navegador) ---

function newDraftCourtId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function newDraftCourt(classLevel: Level): ClassDraftCourt {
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

// Rascunho gravado antes dos níveis virarem tabela guardava o nível da turma
// como texto ("Iniciante"). Sem o `id` não dá pra postar, então um rascunho
// assim (ou qualquer um fora do formato) é descartado — vale um dia de
// trabalho do admin, que monta de novo.
function isLevel(value: unknown): value is Level {
  const level = value as Level | null;
  return (
    typeof level === "object" &&
    level !== null &&
    typeof level.id === "number" &&
    typeof level.name === "string"
  );
}

function isDraftEnrollee(value: unknown): value is ClassDraftEnrollee {
  const enrollee = value as ClassDraftEnrollee | null;
  return (
    typeof enrollee === "object" &&
    enrollee !== null &&
    typeof enrollee.userId === "number" &&
    (enrollee.level === null || isLevel(enrollee.level))
  );
}

function isDraftTimeSlot(value: unknown): value is ClassDraftTimeSlot {
  const slot = value as ClassDraftTimeSlot | null;
  return (
    typeof slot === "object" &&
    slot !== null &&
    typeof slot.startTime === "string" &&
    Array.isArray(slot.courts) &&
    slot.courts.every(
      court => typeof court?.id === "string" && isLevel(court.classLevel),
    ) &&
    Array.isArray(slot.enrollees) &&
    slot.enrollees.every(isDraftEnrollee)
  );
}

// `localStorage` pode lançar (modo privado/bloqueado) ou ter um rascunho
// inválido ou de um formato antigo: nos dois casos é como se não houvesse
// rascunho.
function readClassDraft(): ClassDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ClassDraft;
    if (
      typeof draft?.date !== "string" ||
      !Array.isArray(draft.timeSlots) ||
      !draft.timeSlots.every(isDraftTimeSlot)
    ) {
      return null;
    }
    return draft;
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

// A turma nova segue a ordem dos níveis (`nextCourtLevel`); sem a lista de
// níveis carregada, não acrescenta nada.
function addCourtToDraftTimeSlot(
  draft: ClassDraft,
  startTime: string,
  levels: Level[],
): ClassDraft {
  return updateDraftTimeSlot(draft, startTime, slot => {
    const level = nextCourtLevel(levels, slot.courts.length);
    return canAddCourtToDraftTimeSlot(slot) && level
      ? { ...slot, courts: [...slot.courts, newDraftCourt(level)] }
      : slot;
  });
}

function setDraftCourtLevel(
  draft: ClassDraft,
  courtId: string,
  classLevel: Level,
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

// Horário novo no rascunho, com uma turma (do nível mais fraco — o admin
// troca). Se o horário já existe, ou a lista de níveis ainda não carregou,
// devolve o rascunho como estava.
function addTimeSlotToDraft(
  draft: ClassDraft,
  startTime: string,
  levels: Level[],
): ClassDraft {
  const level = nextCourtLevel(levels, 0);
  if (!level || draft.timeSlots.some(slot => slot.startTime === startTime)) {
    return draft;
  }
  return {
    ...draft,
    timeSlots: sortTimeSlots([
      ...draft.timeSlots,
      { startTime, courts: [newDraftCourt(level)], enrollees: [] },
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

// A mesma conta já está no horário?
function isEnrolleeInDraftTimeSlot(
  slot: ClassDraftTimeSlot,
  enrollee: ClassDraftEnrollee,
): boolean {
  return slot.enrollees.some(e => e.userId === enrollee.userId);
}

function draftEnrolleeName(enrollee: ClassDraftEnrollee): string {
  return enrollee.name;
}

function draftEnrolleeLevel(enrollee: ClassDraftEnrollee): Level | null {
  return enrollee.level;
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
          `${draftEnrolleeName(enrollee)} é ${level?.name} e não há turma ${level?.name} neste horário.`,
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
      courts: slot.courts.map(court => ({ levelId: court.classLevel.id })),
      enrollees: slot.enrollees.map(e => ({ userId: e.userId })),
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
  hasCourtForLevel,
  courtLevelsOpenTo,
  defaultCourtLevel,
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
  previewDraftTimeSlot,
  draftHasProblems,
  countDraftCourts,
  countDraftEnrollees,
  buildCreateTimeSlotsInput,
  MAX_COURTS,
};
