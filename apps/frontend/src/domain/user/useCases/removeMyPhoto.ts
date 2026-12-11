import { useMutation, useQueryClient } from "@tanstack/react-query";
import { userService } from "@domain/user/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function removeMyPhoto() {
  try {
    return await userService.removeMyPhoto();
  } catch (err) {
    throw toActionError(err, "Erro ao remover a foto");
  }
}

export function useRemoveMyPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeMyPhoto,
    onSuccess: me => queryClient.setQueryData(queryKeys.auth.me, me),
  });
}
