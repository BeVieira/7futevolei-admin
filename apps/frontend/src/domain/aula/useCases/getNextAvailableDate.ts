import { useQuery } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function getNextAvailableDate() {
  try {
    return await aulaService.getNextAvailableDate();
  } catch (err) {
    throw toActionError(err, "Erro ao carregar próxima data com aulas");
  }
}

export function useGetNextAvailableDate() {
  return useQuery({
    queryKey: queryKeys.timeSlots.nextAvailableDate,
    queryFn: () => getNextAvailableDate(),
  });
}
