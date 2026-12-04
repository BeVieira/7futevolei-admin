import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import {
  AdminEnrollee,
  DeviceGuest,
  GuestMergeResult,
  GuestEnrollee,
  GuestEnrollmentSummary,
  MyEnrollmentSummary,
} from "./types";

const BASE_URL = `${API_BASE_URL}/time-slots`;
const ENROLLMENTS_URL = `${API_BASE_URL}/enrollments`;
const GUESTS_URL = `${API_BASE_URL}/guests`;

// Sem corpo: quem se inscreve é o usuário da sessão, no lado do perfil.
function enrollMeInTimeSlot(timeSlotId: number) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments`, {
    method: "POST",
  }).then(res => handleResponse(res));
}

function cancelMyEnrollmentInTimeSlot(timeSlotId: number) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/cancel`, {
    method: "POST",
  }).then(res => handleResponse(res));
}

function adminEnrollInTimeSlot(timeSlotId: number, enrollee: AdminEnrollee) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/admin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(enrollee),
  }).then(res => handleResponse(res));
}

// Público: manda o código do aparelho (se já tiver) e devolve o código —
// o mesmo, ou um novo — pra guardar.
function enrollGuestInTimeSlot(
  timeSlotId: number,
  enrollee: GuestEnrollee,
  deviceToken: string | null,
): Promise<{ cancelToken: string }> {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(deviceToken ? { ...enrollee, deviceToken } : enrollee),
  }).then(res => handleResponse(res));
}

function cancelGuestEnrollmentInTimeSlot(
  timeSlotId: number,
  cancelToken: string,
) {
  return apiFetch(`${BASE_URL}/${timeSlotId}/enrollments/guest/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cancelToken }),
  }).then(res => handleResponse(res));
}

function lookupGuestEnrollments(
  cancelTokens: string[],
): Promise<GuestEnrollmentSummary[]> {
  return apiFetch(`${ENROLLMENTS_URL}/guest/lookup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cancelTokens }),
  }).then(res => handleResponse(res));
}

function lookupDeviceGuests(deviceTokens: string[]): Promise<DeviceGuest[]> {
  return apiFetch(`${GUESTS_URL}/lookup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceTokens }),
  }).then(res => handleResponse(res));
}

function claimDeviceGuests(deviceTokens: string[]): Promise<GuestMergeResult> {
  return apiFetch(`${GUESTS_URL}/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceTokens }),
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
  enrollGuestInTimeSlot,
  cancelGuestEnrollmentInTimeSlot,
  lookupGuestEnrollments,
  lookupDeviceGuests,
  claimDeviceGuests,
  removeEnrollment,
  getMyEnrollments,
};
