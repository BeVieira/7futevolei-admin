import { useQuery } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { LIVE_REFRESH_INTERVAL_MS, toActionError } from "@utils";

async function getTimeSlotById(id: number) {
  try {
    return await aulaService.getTimeSlotById(id);
  } catch (err) {
    throw toActionError(err, "Erro ao carregar o horário");
  }
}

export function useGetTimeSlotById(
  id: number,
  options?: { enabled?: boolean },
) {
  const enabled = options?.enabled ?? true;
  return useQuery({
    queryKey: queryKeys.timeSlots.detail(id),
    queryFn: () => getTimeSlotById(id),
    enabled,
    refetchInterval: enabled ? LIVE_REFRESH_INTERVAL_MS : false,
  });
}
