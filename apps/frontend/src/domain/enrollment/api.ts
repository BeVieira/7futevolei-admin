import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import { AdminEnrollRequest, MyEnrollmentSummary } from "./types";

const BASE_URL = `${API_BASE_URL}/time-slots`;
const ENROLLMENTS_URL = `${API_BASE_URL}/enrollments`;

// Quem se inscreve é o usuário da sessão, no lado do perfil. O corpo só leva
// o nível da turma escolhida (quem pode escolher); sem ele, o sistema decide.
function enrollMeInTimeSlot(timeSlotId: number, courtLevelId?: number) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments`, {
    method: "POST",
    ...(courtLevelId === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ courtLevelId }),
        }),
  }).then(res => handleResponse(res));
}

function cancelMyEnrollmentInTimeSlot(timeSlotId: number) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/cancel`, {
    method: "POST",
  }).then(res => handleResponse(res));
}

function adminEnrollInTimeSlot(
  timeSlotId: number,
  enrollee: AdminEnrollRequest,
) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/admin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(enrollee),
  }).then(res => handleResponse(res));
}

function removeEnrollment(timeSlotId: number, enrollmentId: number) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/${enrollmentId}`, {
    method: "DELETE",
  }).then(res => handleResponse(res));
}

function getMyEnrollments(): Promise<MyEnrollmentSummary[]> {
  return apiFetch(`${ENROLLMENTS_URL}/me`).then(res => handleResponse(res));
}

export const enrollmentApi = {
  enrollMeInTimeSlot,
  cancelMyEnrollmentInTimeSlot,
  adminEnrollInTimeSlot,
  removeEnrollment,
  getMyEnrollments,
};
