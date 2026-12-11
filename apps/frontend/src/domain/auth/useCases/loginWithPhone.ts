import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authService } from "@domain/auth/service";
import { PhoneLoginInput } from "@domain/auth/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function loginWithPhone(input: PhoneLoginInput) {
  try {
    return await authService.loginWithPhone(input);
  } catch (err) {
    throw toActionError(err, "Erro ao entrar");
  }
}

export function useLoginWithPhone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: loginWithPhone,
    onSuccess: me => queryClient.setQueryData(queryKeys.auth.me, me),
  });
}
