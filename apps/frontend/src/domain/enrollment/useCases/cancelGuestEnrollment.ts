import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function cancelGuestEnrollment(timeSlotId: number, cancelToken: string) {
  try {
    await enrollmentService.cancelGuestEnrollmentInTimeSlot(
      timeSlotId,
      cancelToken,
    );
  } catch (err) {
    throw toActionError(err, "Erro ao cancelar inscrição");
  }
}

// Convidado sem conta cancelando com o código guardado neste aparelho.
export function useCancelGuestEnrollment(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cancelToken: string) =>
      cancelGuestEnrollment(timeSlotId, cancelToken),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
      return queryClient.invalidateQueries({
        queryKey: queryKeys.enrollments.guest,
      });
    },
  });
}
