import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authService } from "@domain/auth/service";
import { ChangePasswordInput } from "@domain/auth/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function changePassword(input: ChangePasswordInput) {
  try {
    return await authService.changePassword(input);
  } catch (err) {
    throw toActionError(err, "Erro ao trocar a senha");
  }
}

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: changePassword,
    onSuccess: me => queryClient.setQueryData(queryKeys.auth.me, me),
  });
}
