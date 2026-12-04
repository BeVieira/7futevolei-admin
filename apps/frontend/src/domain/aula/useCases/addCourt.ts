import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { ClassLevel } from "@domain/aula/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function addCourt(timeSlotId: number, classLevel: ClassLevel) {
  try {
    return await aulaService.addCourtToTimeSlot(timeSlotId, classLevel);
  } catch (err) {
    throw toActionError(err, "Erro ao adicionar a quadra");
  }
}

// Turma nova num horário postado: o backend promove da espera daquele nível.
export function useAddCourt(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (classLevel: ClassLevel) => addCourt(timeSlotId, classLevel),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
    },
  });
}
