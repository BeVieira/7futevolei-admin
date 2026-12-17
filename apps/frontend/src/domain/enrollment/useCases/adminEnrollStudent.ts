import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { AdminEnrollRequest } from "@domain/enrollment/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function adminEnrollStudent(
  timeSlotId: number,
  enrollee: AdminEnrollRequest,
) {
  try {
    await enrollmentService.adminEnrollInTimeSlot(timeSlotId, enrollee);
  } catch (err) {
    throw toActionError(err, "Erro ao inscrever aluno");
  }
}

// Admin inscrevendo um usuário cadastrado. A "última aula" dele muda a lista
// de alunos.
export function useAdminEnrollStudent(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enrollee: AdminEnrollRequest) =>
      adminEnrollStudent(timeSlotId, enrollee),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.students.all });
    },
  });
}
