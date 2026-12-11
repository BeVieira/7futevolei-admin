import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authService } from "@domain/auth/service";
import { pushService } from "@domain/push/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

// Exclui a própria conta (o backend anonimiza). Como no logout, desinscreve
// o push deste aparelho (best-effort) antes de a sessão cair.
async function deleteAccount(password?: string) {
  await pushService.disable().catch(() => {});

  try {
    await authService.deleteAccount(password);
  } catch (err) {
    throw toActionError(err, "Erro ao excluir a conta");
  }
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAccount,
    // Nada da conta sobra em cache; já marca "ninguém logado".
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(queryKeys.auth.me, null);
    },
  });
}
