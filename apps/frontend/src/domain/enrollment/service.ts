import { enrollmentApi } from "./api";
import {
  AdminEnrollRequest,
  EnrollmentStatus,
  MyEnrollmentSummary,
  Side,
} from "./types";

function enrollMeInTimeSlot(timeSlotId: number, courtLevelId?: number) {
  return enrollmentApi.enrollMeInTimeSlot(timeSlotId, courtLevelId);
}

function cancelMyEnrollmentInTimeSlot(timeSlotId: number) {
  return enrollmentApi.cancelMyEnrollmentInTimeSlot(timeSlotId);
}

function adminEnrollInTimeSlot(
  timeSlotId: number,
  enrollee: AdminEnrollRequest,
) {
  return enrollmentApi.adminEnrollInTimeSlot(timeSlotId, enrollee);
}

function removeEnrollment(timeSlotId: number, enrollmentId: number) {
  return enrollmentApi.removeEnrollment(timeSlotId, enrollmentId);
}

function getMyEnrollments() {
  return enrollmentApi.getMyEnrollments();
}

function sideLabel(side: Side): string {
  return side === "LEFT" ? "Esquerda" : "Direita";
}

function statusLabel(status: EnrollmentStatus): string {
  switch (status) {
    case "CONFIRMED":
      return "Confirmado";
    case "WAITLISTED":
      return "Lista de espera";
    case "AWAITING_LEVEL":
      return "Aguardando nível";
  }
}

// A inscrição do usuário logado num horário, a partir de "minhas aulas" —
// é assim que a tela pública sabe se mostra "Quero participar" ou
// "Cancelar minha vaga" (a lista pública só tem nomes).
function findMyEnrollmentInTimeSlot(
  myEnrollments: MyEnrollmentSummary[],
  timeSlotId: number,
): MyEnrollmentSummary | null {
  return myEnrollments.find(e => e.timeSlot.id === timeSlotId) ?? null;
}

export const enrollmentService = {
  enrollMeInTimeSlot,
  cancelMyEnrollmentInTimeSlot,
  adminEnrollInTimeSlot,
  removeEnrollment,
  getMyEnrollments,
  sideLabel,
  statusLabel,
  findMyEnrollmentInTimeSlot,
};
