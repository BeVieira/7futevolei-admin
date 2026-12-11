import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authService } from "@domain/auth/service";
import { RegisterInput } from "@domain/auth/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function register(input: RegisterInput) {
  try {
    return await authService.register({ ...input, name: input.name.trim() });
  } catch (err) {
    throw toActionError(err, "Erro ao criar a conta");
  }
}

// O backend já abre a sessão no cadastro: o usuário vai direto pro cache.
export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: register,
    onSuccess: me => queryClient.setQueryData(queryKeys.auth.me, me),
  });
}
