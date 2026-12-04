import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { AdminEnrollee } from "@domain/enrollment/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function adminEnrollStudent(timeSlotId: number, enrollee: AdminEnrollee) {
  try {
    await enrollmentService.adminEnrollInTimeSlot(timeSlotId, enrollee);
  } catch (err) {
    throw toActionError(err, "Erro ao inscrever aluno");
  }
}

// Admin inscrevendo uma conta ou um convidado (cadastrado ou novo). Um
// convidado novo e a "última aula" de cada um mudam a lista de alunos.
export function useAdminEnrollStudent(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enrollee: AdminEnrollee) =>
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
