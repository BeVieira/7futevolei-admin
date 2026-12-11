import { ReceiptSummary } from "@domain/receipt/types";

export type Side = "LEFT" | "RIGHT";
export type EnrollmentStatus = "CONFIRMED" | "WAITLISTED";

// Inscrição no detalhe público da turma: só nome exibido e lado.
export type EnrollmentSummary = {
  id: number;
  studentName: string;
  side: Side;
  createdAt: string;
};

// Inscrição na visão do admin.
export type AdminEnrollmentSummary = EnrollmentSummary & {
  userId: number;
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
    createdAt: string;
  };
  classSession: {
    id: number;
    date: string;
    startTime: string;
    endTime: string;
    classLevel: string;
  };
  receipt: ReceiptSummary | null;
};
