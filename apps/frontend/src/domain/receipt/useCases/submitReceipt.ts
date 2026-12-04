import { useMutation, useQueryClient } from "@tanstack/react-query";
import { receiptService } from "@domain/receipt/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function submitReceipt(
  timeSlotId: number,
  enrollmentId: number,
  file: File,
) {
  try {
    return await receiptService.submitReceipt(timeSlotId, enrollmentId, file);
  } catch (err) {
    throw toActionError(err, "Erro ao enviar comprovante");
  }
}

export function useSubmitReceipt(timeSlotId: number, enrollmentId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => submitReceipt(timeSlotId, enrollmentId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.enrollments.mine,
      });
    },
  });
}
