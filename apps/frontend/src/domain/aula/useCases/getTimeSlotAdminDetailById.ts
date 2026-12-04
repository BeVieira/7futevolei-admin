import { useQuery } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";
import { LIVE_REFRESH_INTERVAL_MS, toActionError } from "@utils";

async function getTimeSlotAdminDetailById(id: number) {
  try {
    return await aulaService.getTimeSlotAdminDetailById(id);
  } catch (err) {
    throw toActionError(err, "Erro ao carregar o horário");
  }
}

// Detalhe do horário na visão do admin: quem é convidado, o nível de cada
// inscrito, a quadra e os comprovantes. Rota protegida por `requireAdmin` —
// uma sessão vencida responde 401 e o `apiFetch` renova antes de repetir, em
// vez de cair silenciosamente na visão pública.
export function useGetTimeSlotAdminDetailById(id: number) {
  return useQuery({
    queryKey: queryKeys.timeSlots.adminDetail(id),
    queryFn: () => getTimeSlotAdminDetailById(id),
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
  });
}
