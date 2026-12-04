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

// Inscrição na visão do admin. Conta: `userId`; convidado: `guestId`; os
// dois null = convidado legado (só o nome, de antes dos convidados
// cadastrados). `level` é o nível atual da pessoa; `courtId`, a turma em que
// está confirmada. Convidado não tem tela de comprovante.
export type AdminEnrollmentSummary = EnrollmentSummary & {
  userId: number | null;
  guestId: number | null;
  level: ClassLevel | null;
  courtId: number | null;
  receipt: ReceiptSummary | null;
};

// Quem o admin está inscrevendo: uma conta (entra no lado do perfil), um
// convidado cadastrado (no lado dele, ou no `side` escolhido) ou um
// convidado novo pelo nome, com o lado escolhido na hora.
export type AdminEnrollee =
  | { userId: number }
  | { guestId: number; side?: Side }
  | { guestName: string; side: Side; level?: ClassLevel | null };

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

// Convidado sem conta se inscrevendo sozinho: nome digitado e lado.
export type GuestEnrollee = { guestName: string; side: Side };

// Inscrição de convidado feita deste aparelho, achada pelo código do
// aparelho guardado no navegador (ver `enrollmentService`).
export type GuestEnrollmentSummary = {
  cancelToken: string;
  timeSlotId: number;
  enrollment: {
    id: number;
    studentName: string;
    side: Side;
    status: EnrollmentStatus;
    classLevel: ClassLevel | null;
    createdAt: string;
  };
};

// Um convidado deste aparelho (pelos códigos guardados), oferecido pra
// juntar ao perfil de quem logou.
export type DeviceGuest = {
  name: string;
  level: ClassLevel | null;
  enrollmentsCount: number;
};

// Resultado de juntar convidados numa pessoa: inscrições que passaram e as
// que ficaram no convidado (o destino já estava naquele horário).
export type GuestMergeResult = {
  moved: number;
  conflicts: number;
};
