import { useMutation, useQueryClient } from "@tanstack/react-query";
import { userService } from "@domain/user/service";
import { queryKeys } from "@domain/queryKeys";
import { resizeImageToJpeg, toActionError } from "@utils";

async function setMyPhoto(file: File) {
  try {
    return await userService.setMyPhoto(await resizeImageToJpeg(file));
  } catch (err) {
    throw toActionError(err, "Erro ao enviar a foto");
  }
}

// Sobe a foto de perfil (reduzida no aparelho antes de enviar).
export function useSetMyPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setMyPhoto,
    onSuccess: me => queryClient.setQueryData(queryKeys.auth.me, me),
  });
}
