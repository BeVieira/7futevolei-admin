import { receiptApi } from "./api";
import { ReceiptStatus } from "./types";

function submitReceipt(timeSlotId: number, enrollmentId: number, file: File) {
  return receiptApi.submitReceipt(timeSlotId, enrollmentId, file);
}

function reviewReceipt(
  timeSlotId: number,
  enrollmentId: number,
  status: "APPROVED" | "REJECTED",
  adminComment?: string,
) {
  return receiptApi.reviewReceipt(
    timeSlotId,
    enrollmentId,
    status,
    adminComment,
  );
}

function receiptStatusLabel(status: ReceiptStatus): string {
  switch (status) {
    case "PENDING":
      return "Aguardando avaliação";
    case "APPROVED":
      return "Aprovado";
    case "REJECTED":
      return "Negado";
  }
}

export const receiptService = {
  submitReceipt,
  reviewReceipt,
  receiptStatusLabel,
};
