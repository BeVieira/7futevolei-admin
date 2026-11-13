import { useQuery } from "@tanstack/react-query";
import { aulaService } from "@domain/aula/service";
import { queryKeys } from "@domain/queryKeys";

// Rascunho do dia que o admin está montando neste navegador (`null` = não
// tem). Sob `queryKeys` pra que gerar/editar/postar atualize a tela toda de
// uma vez, como o convite de push. Nunca fica velho sozinho: só muda pelas
// mutations do rascunho.
export function useGetClassDraft() {
  return useQuery({
    queryKey: queryKeys.classDraft,
    queryFn: aulaService.readClassDraft,
    staleTime: Infinity,
  });
}
