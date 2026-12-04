import { useMutation, useQueryClient } from "@tanstack/react-query";
import { receiptService, queryKeys } from "@domain";
import { toActionError } from "@utils";

async function reviewReceipt(
  timeSlotId: number,
  enrollmentId: number,
  status: "APPROVED" | "REJECTED",
  adminComment?: string,
) {
  try {
    return await receiptService.reviewReceipt(
      timeSlotId,
      enrollmentId,
      status,
      adminComment,
    );
  } catch (err) {
    throw toActionError(err, "Erro ao avaliar comprovante");
  }
}

export function useReviewReceipt(timeSlotId: number, enrollmentId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      status,
      adminComment,
    }: {
      status: "APPROVED" | "REJECTED";
      adminComment?: string;
    }) => reviewReceipt(timeSlotId, enrollmentId, status, adminComment),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
    },
  });
}
