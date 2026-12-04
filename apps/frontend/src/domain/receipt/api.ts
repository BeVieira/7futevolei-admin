import { ReceiptSummary } from "./types";
import { API_BASE_URL, apiFetch, handleResponse } from "@utils";

const BASE_URL = `${API_BASE_URL}/time-slots`;

function submitReceipt(
  timeSlotId: number,
  enrollmentId: number,
  file: File,
): Promise<ReceiptSummary> {
  const formData = new FormData();
  formData.append("file", file);

  return apiFetch(
    `${BASE_URL}/${timeSlotId}/enrollments/${enrollmentId}/receipt`,
    { method: "POST", body: formData },
  ).then(res => handleResponse(res));
}

function reviewReceipt(
  timeSlotId: number,
  enrollmentId: number,
  status: "APPROVED" | "REJECTED",
  adminComment?: string,
): Promise<ReceiptSummary> {
  return apiFetch(
    `${BASE_URL}/${timeSlotId}/enrollments/${enrollmentId}/receipt`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, adminComment }),
    },
  ).then(res => handleResponse(res));
}

export const receiptApi = {
  submitReceipt,
  reviewReceipt,
};
