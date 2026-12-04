import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function deleteTimeSlot(id: number) {
  try {
    await aulaService.deleteTimeSlot(id);
  } catch (err) {
    throw toActionError(err, "Erro ao excluir o horário");
  }
}

// Exclui o horário com as quadras e inscrições (o backend avisa os
// inscritos).
export function useDeleteTimeSlot(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteTimeSlot(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
    },
  });
}
