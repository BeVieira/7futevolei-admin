import {
  AdminEnrollee,
  AdminEnrollmentSummary,
  EnrollmentSummary,
  Side,
} from "@domain/enrollment/types";

export const CLASS_LEVELS = ["Iniciante", "Intermediário", "Avançado"] as const;

export type ClassLevel = (typeof CLASS_LEVELS)[number];

export type ClassSessionSummary = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  classLevel: ClassLevel;
  capacity: number;
  lockAt: string | null;
  isLocked: boolean;
  confirmedCount: number;
  waitlistCount: number;
  confirmedLeft: string[];
  confirmedRight: string[];
  waitlist: string[];
};

// Detalhe da turma. Por padrão, a visão pública (só nome e lado de cada
// inscrição); `AdminClassSessionDetail` é a do admin.
export type ClassSessionDetail<E = EnrollmentSummary> = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  classLevel: ClassLevel;
  capacity: number;
  lockAt: string | null;
  isLocked: boolean;
  confirmedCount: number;
  waitlistCount: number;
  confirmed: E[];
  waitlist: E[];
};

export type AdminClassSessionDetail =
  ClassSessionDetail<AdminEnrollmentSummary>;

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
// dele (ver `aulaService.readClassDraft`), então ninguém mais vê as turmas
// nem os inscritos até "Postar turmas". O usuário cadastrado guarda nome,
// foto e lado só pra exibir no rascunho — ao postar, vai só o `userId` e o
// backend usa o lado atual do perfil.
export type ClassDraftEnrollee =
  | { userId: number; name: string; photoUrl: string | null; side: Side }
  | { guestName: string; side: Side };

// Uma turma do rascunho (uma quadra de um horário). `id` só identifica a
// turma dentro do rascunho (chave do React, alvo de remover/inscrever).
export type ClassDraftCourt = {
  id: string;
  classLevel: ClassLevel;
  enrollees: ClassDraftEnrollee[];
};

export type ClassDraftTimeSlot = {
  startTime: string;
  courts: ClassDraftCourt[];
};

export type ClassDraft = {
  date: string; // YYYY-MM-DD
  lockAt: string | null;
  timeSlots: ClassDraftTimeSlot[];
};

// Inscrito do rascunho com a posição que vai ter ao postar.
export type ClassDraftEnrolleePreview = {
  enrollee: ClassDraftEnrollee;
  index: number; // posição em `court.enrollees`, pra remover
};

// Corpo do POST /class-sessions/bulk (postar o rascunho).
export type CreateClassesForDayInput = {
  date: string;
  lockAt?: string;
  timeSlots: {
    startTime: string;
    courts: { classLevel: ClassLevel; enrollees: AdminEnrollee[] }[];
  }[];
};
