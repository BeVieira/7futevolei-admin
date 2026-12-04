import {
  AdminEnrollee,
  AdminEnrollmentSummary,
  EnrollmentSummary,
  Side,
} from "@domain/enrollment/types";

export const CLASS_LEVELS = ["Iniciante", "Intermediário", "Avançado"] as const;

export type ClassLevel = (typeof CLASS_LEVELS)[number];

// Uma turma (quadra) do horário, exclusiva de um nível.
export type Court = {
  id: number;
  classLevel: ClassLevel;
  capacity: number;
};

// Horário: onde o aluno se inscreve. O sistema coloca na turma do nível
// dele; a vaga e a fila são de cada turma. `capacity` é a soma das turmas.
type TimeSlotBase = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  lockAt: string | null;
  isLocked: boolean;
  capacity: number;
  courts: Court[];
  confirmedCount: number;
  waitlistCount: number;
};

// Uma turma na visão pública: o nível, os nomes de cada lado e quantos
// esperam vaga naquele nível.
export type CourtLineup = {
  courtId: number;
  classLevel: ClassLevel;
  capacity: number;
  left: string[];
  right: string[];
  waitlistCount: number;
};

// Lista do dia (visão pública): as turmas, a espera e quem aguarda nível —
// só nomes.
export type TimeSlotSummary = TimeSlotBase & {
  confirmedLeft: string[];
  confirmedRight: string[];
  waitlist: string[];
  awaiting: string[];
  lineups: CourtLineup[];
};

// Detalhe do horário. Por padrão, a visão pública (só nome e lado de cada
// inscrição); `AdminTimeSlotDetail` é a do admin.
export type TimeSlotDetail<E = EnrollmentSummary> = TimeSlotBase & {
  confirmed: E[];
  waitlist: E[];
  // Inscritos sem nível: não ocupam vaga até o admin classificar.
  awaiting: E[];
};

export type AdminTimeSlotDetail = TimeSlotDetail<AdminEnrollmentSummary>;

// Um bloco do formulário "Criar turmas": o horário e o nível de cada turma.
export type TimeSlotInput = {
  startTime: string;
  levels: ClassLevel[];
};

// Um disparo do aviso "turmas abertas" (push pra todos os aparelhos).
export type ClassOpeningNotification = {
  classDate: string; // YYYY-MM-DD — dia das turmas anunciadas
  sentAt: string;
  devicesNotified: number;
};

// Rascunho do dia que o admin monta antes de postar: só existe no navegador
// dele (ver `aulaService.readClassDraft`), então ninguém mais vê os horários
// nem os inscritos até "Postar turmas". Conta e convidado guardam nome, lado
// e nível só pra exibir no rascunho — ao postar vai só o id, e o backend usa
// o lado atual do perfil da conta. Convidado novo vai pelo nome.
export type ClassDraftEnrollee =
  | {
      userId: number;
      name: string;
      photoUrl: string | null;
      side: Side;
      level: ClassLevel | null;
    }
  | { guestId: number; name: string; side: Side; level: ClassLevel | null }
  | { guestName: string; side: Side; level?: ClassLevel | null };

// Uma turma do rascunho. `id` só identifica a turma dentro do rascunho
// (chave do React, alvo de remover/mudar o nível).
export type ClassDraftCourt = {
  id: string;
  classLevel: ClassLevel;
};

// Um horário do rascunho: as turmas e os inscritos (no horário — o sistema
// coloca cada um na turma do nível), na ordem em que entram na fila.
export type ClassDraftTimeSlot = {
  startTime: string;
  courts: ClassDraftCourt[];
  enrollees: ClassDraftEnrollee[];
};

export type ClassDraft = {
  date: string; // YYYY-MM-DD
  lockAt: string | null;
  timeSlots: ClassDraftTimeSlot[];
};

// Inscrito do rascunho com a posição que vai ter ao postar.
export type ClassDraftEnrolleePreview = {
  enrollee: ClassDraftEnrollee;
  index: number; // posição em `slot.enrollees`, pra remover
};

// Corpo do POST /time-slots/bulk (postar o rascunho).
export type CreateTimeSlotsForDayInput = {
  date: string;
  lockAt?: string;
  timeSlots: {
    startTime: string;
    courts: { classLevel: ClassLevel }[];
    enrollees: AdminEnrollee[];
  }[];
};

export type TimeSlotChanges = Partial<{
  startTime: string;
  endTime: string;
  lockAt: string | null;
}>;

// Nível (só com a turma vazia de confirmados) e/ou capacidade.
export type CourtChanges = Partial<{
  classLevel: ClassLevel;
  capacity: number;
}>;
