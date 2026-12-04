import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function removeEnrollment(timeSlotId: number, enrollmentId: number) {
  try {
    await enrollmentService.removeEnrollment(timeSlotId, enrollmentId);
  } catch (err) {
    throw toActionError(err, "Erro ao remover aluno");
  }
}

export function useRemoveEnrollment(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enrollmentId: number) =>
      removeEnrollment(timeSlotId, enrollmentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
    },
  });
}
