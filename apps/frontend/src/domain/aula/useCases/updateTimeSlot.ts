import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { TimeSlotChanges } from "@domain/aula/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function updateTimeSlot(id: number, changes: TimeSlotChanges) {
  try {
    return await aulaService.updateTimeSlot(id, changes);
  } catch (err) {
    throw toActionError(err, "Erro ao atualizar o horário");
  }
}

// Início/fim/trava do horário (não mexe nas vagas).
export function useUpdateTimeSlot(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: TimeSlotChanges) => updateTimeSlot(id, changes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(id),
      });
    },
  });
}
