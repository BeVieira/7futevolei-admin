import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function enrollStudent(timeSlotId: number, courtLevelId?: number) {
  try {
    await enrollmentService.enrollMeInTimeSlot(timeSlotId, courtLevelId);
  } catch (err) {
    throw toActionError(err, "Erro ao inscrever");
  }
}

// Inscreve o usuário logado, no lado preferido do perfil. O `onSuccess` espera "minhas aulas"
// recarregar antes de a mutation terminar — é de lá que o card sabe que a
// pessoa está inscrita, então sem esperar o botão "Quero participar"
// piscaria de volta por um instante.
export function useEnrollStudent(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    // `courtLevelId`: a turma escolhida (só quem tem mais de uma opção).
    mutationFn: (courtLevelId?: number) =>
      enrollStudent(timeSlotId, courtLevelId),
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
