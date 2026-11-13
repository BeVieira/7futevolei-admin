import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { ClassDraft } from "@domain/aula/types";
import { queryKeys } from "@domain/queryKeys";

// Grava o rascunho inteiro (gerado agora ou editado pela tela com as funções
// puras de `aulaService`). `null` descarta. Só mexe no navegador e o storage
// já engole erro — não tem o que traduzir com `toActionError`.
async function saveClassDraft(draft: ClassDraft | null) {
  if (draft) {
    aulaService.saveClassDraft(draft);
  } else {
    aulaService.clearClassDraft();
  }
  return draft;
}

export function useSaveClassDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveClassDraft,
    // `setQueryData`, não `invalidateQueries`: o cache é a fonte da verdade
    // mesmo quando o storage falha (modo privado), então não dá pra reler.
    onSuccess: draft => {
      queryClient.setQueryData(queryKeys.classDraft, draft);
    },
  });
}
