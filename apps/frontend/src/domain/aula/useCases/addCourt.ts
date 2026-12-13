import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function addCourt(timeSlotId: number, levelId: number) {
  try {
    return await aulaService.addCourtToTimeSlot(timeSlotId, levelId);
  } catch (err) {
    throw toActionError(err, "Erro ao adicionar a quadra");
  }
}

// Turma nova num horário postado: o backend promove da espera daquele nível.
export function useAddCourt(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (levelId: number) => addCourt(timeSlotId, levelId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
    },
  });
}
