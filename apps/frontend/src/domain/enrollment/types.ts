import { ClassLevel } from "@domain/aula/types";
import { ReceiptSummary } from "@domain/receipt/types";

export type Side = "LEFT" | "RIGHT";
// AWAITING_LEVEL: a pessoa ainda não tem nível — não ocupa vaga até o admin
// classificar.
export type EnrollmentStatus = "CONFIRMED" | "WAITLISTED" | "AWAITING_LEVEL";

// Inscrição no detalhe público do horário: nome exibido, lado e o nível da
// turma em que entrou (null = aguardando nível).
export type EnrollmentSummary = {
  id: number;
  studentName: string;
  side: Side;
  classLevel: ClassLevel | null;
  createdAt: string;
};

// Inscrição na visão do admin: `level` é o nível atual da pessoa;
// `courtId`, a turma em que está confirmada.
export type AdminEnrollmentSummary = EnrollmentSummary & {
  userId: number;
  level: ClassLevel | null;
  // Convidado não paga pelo app: fica fora da cobrança.
  isGuest: boolean;
  courtId: number | null;
  receipt: ReceiptSummary | null;
};

// Quem o admin está inscrevendo: um usuário cadastrado (entra no lado do
// perfil dele).
export type AdminEnrollee = { userId: number };

export type MyEnrollmentSummary = {
  enrollment: {
    id: number;
    side: Side;
    status: EnrollmentStatus;
    // Nível da turma da inscrição; null enquanto aguarda nível.
    classLevel: ClassLevel | null;
    createdAt: string;
  };
  timeSlot: {
    id: number;
    date: string;
    startTime: string;
    endTime: string;
  };
  // Turma em que está confirmado; null na espera ou aguardando nível.
  court: { id: number; classLevel: ClassLevel } | null;
  receipt: ReceiptSummary | null;
};
