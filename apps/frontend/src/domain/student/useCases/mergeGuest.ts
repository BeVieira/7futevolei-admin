import { useMutation, useQueryClient } from "@tanstack/react-query";
import { studentService } from "@domain/student/service";
import { Student } from "@domain/student/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

type Vars = { guestId: number; into: Pick<Student, "kind" | "id"> };

async function mergeGuest({ guestId, into }: Vars) {
  try {
    return await studentService.mergeGuest(guestId, into);
  } catch (err) {
    throw toActionError(err, "Erro ao juntar os alunos");
  }
}

// Admin juntando um convidado duplicado em outra pessoa. As inscrições mudam
// de dono, então os horários também recarregam.
export function useMergeGuest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: mergeGuest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.students.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.allDetails,
      });
    },
  });
}
