import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { CourtChanges } from "@domain/aula/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function updateCourt(courtId: number, changes: CourtChanges) {
  try {
    return await aulaService.updateCourt(courtId, changes);
  } catch (err) {
    throw toActionError(err, "Erro ao atualizar a quadra");
  }
}

// Nível (só com a turma vazia) e/ou capacidade de uma turma do horário
// `timeSlotId` — o backend reencaixa a espera daquele nível.
export function useUpdateCourt(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { courtId: number; changes: CourtChanges }) =>
      updateCourt(vars.courtId, vars.changes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
    },
  });
}
