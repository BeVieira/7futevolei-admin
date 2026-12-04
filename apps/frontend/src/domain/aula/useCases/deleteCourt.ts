import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function deleteCourt(courtId: number) {
  try {
    await aulaService.deleteCourt(courtId);
  } catch (err) {
    throw toActionError(err, "Erro ao remover a quadra");
  }
}

// Remove uma quadra do horário `timeSlotId`: menos vagas, os últimos
// confirmados a entrar voltam pra espera.
export function useDeleteCourt(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (courtId: number) => deleteCourt(courtId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
    },
  });
}
