import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function claimDeviceGuests() {
  try {
    return await enrollmentService.claimDeviceGuests();
  } catch (err) {
    throw toActionError(err, "Erro ao juntar ao seu perfil");
  }
}

// Junta os convidados deste aparelho à conta logada: as vagas de convidado
// viram inscrições da conta, e o nível/lado completam o perfil.
export function useClaimDeviceGuests() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: claimDeviceGuests,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.auth.me });
      queryClient.invalidateQueries({ queryKey: queryKeys.enrollments.mine });
      queryClient.invalidateQueries({ queryKey: queryKeys.enrollments.guest });
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
    },
  });
}
