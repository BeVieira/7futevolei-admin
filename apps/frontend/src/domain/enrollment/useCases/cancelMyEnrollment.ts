import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function cancelMyEnrollment(timeSlotId: number) {
  try {
    await enrollmentService.cancelMyEnrollmentInTimeSlot(timeSlotId);
  } catch (err) {
    throw toActionError(err, "Erro ao cancelar inscrição");
  }
}

// Mesmo cuidado do `useEnrollStudent`: termina só depois de "minhas aulas"
// recarregar, pra o card não mostrar a vaga cancelada por um instante.
export function useCancelMyEnrollment(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelMyEnrollment(timeSlotId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
      return queryClient.invalidateQueries({
        queryKey: queryKeys.enrollments.mine,
      });
    },
  });
}
