import { useQuery } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { LIVE_REFRESH_INTERVAL_MS, toActionError } from "@utils";

async function getTimeSlotsByDate(date: string) {
  try {
    return await aulaService.getTimeSlotsByDate(date);
  } catch (err) {
    throw toActionError(err, "Erro ao carregar aulas");
  }
}

export function useGetTimeSlotsByDate(
  date: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.timeSlots.byDate(date),
    queryFn: () => getTimeSlotsByDate(date),
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    enabled: options?.enabled ?? true,
  });
}
