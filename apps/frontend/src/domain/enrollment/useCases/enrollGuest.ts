import { useMutation, useQueryClient } from "@tanstack/react-query";
import { enrollmentService } from "@domain/enrollment/service";
import { GuestEnrollee } from "@domain/enrollment/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function enrollGuest(timeSlotId: number, enrollee: GuestEnrollee) {
  try {
    await enrollmentService.enrollGuestInTimeSlot(timeSlotId, enrollee);
  } catch (err) {
    throw toActionError(err, "Erro ao inscrever");
  }
}

// Inscrição sem conta, só com nome e lado. Mesmo cuidado do
// `useEnrollStudent`: termina só depois de as inscrições deste aparelho
// recarregarem, pra o card já abrir mostrando a vaga.
export function useEnrollGuest(timeSlotId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enrollee: GuestEnrollee) => enrollGuest(timeSlotId, enrollee),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.detail(timeSlotId),
      });
      return queryClient.invalidateQueries({
        queryKey: queryKeys.enrollments.guest,
      });
    },
  });
}
