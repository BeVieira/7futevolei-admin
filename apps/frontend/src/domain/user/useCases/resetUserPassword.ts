import { useMutation } from "@tanstack/react-query";
import { userService } from "@domain/user/service";
import { toActionError } from "@utils";

async function resetUserPassword(userId: number) {
  try {
    return await userService.resetPassword(userId);
  } catch (err) {
    throw toActionError(err, "Erro ao redefinir a senha");
  }
}

export function useResetUserPassword() {
  return useMutation({ mutationFn: resetUserPassword });
}
