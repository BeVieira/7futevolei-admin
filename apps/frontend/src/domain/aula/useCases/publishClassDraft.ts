import { useMutation, useQueryClient } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { ClassDraft } from "@domain/aula/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

// "Postar turmas": manda o rascunho inteiro (turmas + inscrições prévias)
// num POST só — o backend cria tudo numa transação — e só então apaga o
// rascunho deste navegador. Se falhar, o rascunho fica intacto pra corrigir
// e tentar de novo.
async function publishClassDraft(draft: ClassDraft) {
  try {
    const created = await aulaService.createClassesForDay(
      aulaService.buildCreateClassesInput(draft),
    );
    aulaService.clearClassDraft();
    return created;
  } catch (err) {
    throw toActionError(err, "Erro ao postar turmas");
  }
}

export function usePublishClassDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: publishClassDraft,
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.classDraft, null);
      queryClient.invalidateQueries({ queryKey: queryKeys.classes.all });
    },
  });
}
