import { useQuery } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function getDeviceGuests() {
  try {
    return await enrollmentService.getDeviceGuests();
  } catch (err) {
    throw toActionError(err, "Erro ao carregar os convidados deste aparelho");
  }
}

// Convidados deste aparelho, pra oferecer juntar ao perfil. `enabled` só
// com alguém logado.
export function useGetDeviceGuests(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: queryKeys.enrollments.deviceGuests,
    queryFn: getDeviceGuests,
    enabled: options?.enabled ?? true,
  });
}
