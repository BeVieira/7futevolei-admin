import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import {
  AdminTimeSlotDetail,
  ClassLevel,
  ClassOpeningNotification,
  Court,
  CourtChanges,
  CreateTimeSlotsForDayInput,
  TimeSlotChanges,
  TimeSlotDetail,
  TimeSlotSummary,
} from "./types";

const BASE_URL = `${API_BASE_URL}/time-slots`;
const COURTS_URL = `${API_BASE_URL}/courts`;

function getTimeSlotsByDate(date: string): Promise<TimeSlotSummary[]> {
  return apiFetch(`${BASE_URL}?date=${date}`).then(res => handleResponse(res));
}

function getTimeSlotById(id: number): Promise<TimeSlotDetail> {
  return apiFetch(`${BASE_URL}/${id}`).then(res => handleResponse(res));
}

function getTimeSlotAdminDetailById(id: number): Promise<AdminTimeSlotDetail> {
  return apiFetch(`${BASE_URL}/${id}/admin`).then(res => handleResponse(res));
}

function getClassDatesByMonth(month: string): Promise<string[]> {
  return apiFetch(`${BASE_URL}/dates?month=${month}`)
    .then(res => handleResponse<{ dates: string[] }>(res))
    .then(body => body.dates);
}

function getNextAvailableDate(): Promise<string> {
  return apiFetch(`${BASE_URL}/next-available-date`)
    .then(res => handleResponse<{ date: string }>(res))
    .then(body => body.date);
}

function createTimeSlotsForDay(
  input: CreateTimeSlotsForDayInput,
): Promise<TimeSlotSummary[]> {
  return apiFetch(`${BASE_URL}/bulk`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(res => handleResponse(res));
}

function updateTimeSlot(id: number, changes: TimeSlotChanges): Promise<void> {
  return apiFetch(`${BASE_URL}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  }).then(res => handleResponse(res));
}

function deleteTimeSlot(id: number): Promise<void> {
  return apiFetch(`${BASE_URL}/${id}`, { method: "DELETE" }).then(res =>
    handleResponse(res),
  );
}

function addCourtToTimeSlot(
  timeSlotId: number,
  classLevel: ClassLevel,
): Promise<Court> {
  return apiFetch(`${BASE_URL}/${timeSlotId}/courts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ classLevel }),
  }).then(res => handleResponse(res));
}

function updateCourt(courtId: number, changes: CourtChanges): Promise<Court> {
  return apiFetch(`${COURTS_URL}/${courtId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  }).then(res => handleResponse(res));
}

function deleteCourt(courtId: number): Promise<void> {
  return apiFetch(`${COURTS_URL}/${courtId}`, { method: "DELETE" }).then(res =>
    handleResponse(res),
  );
}

function getOpeningNotificationToday(): Promise<ClassOpeningNotification | null> {
  return apiFetch(`${BASE_URL}/opening-notification`)
    .then(res =>
      handleResponse<{ lastSentToday: ClassOpeningNotification | null }>(res),
    )
    .then(body => body.lastSentToday);
}

function notifyClassesOpened(
  date: string,
  force: boolean,
): Promise<ClassOpeningNotification> {
  return apiFetch(`${BASE_URL}/opening-notification`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, force }),
  }).then(res => handleResponse(res));
}

export const aulaApi = {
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
};
