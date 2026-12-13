import { useQuery } from "@tanstack/react-query";
import { levelService } from "@domain/level/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function getLevels() {
  try {
    return await levelService.listLevels();
  } catch (err) {
    throw toActionError(err, "Erro ao carregar os níveis");
  }
}

// Níveis ativos, do mais fraco pro mais forte: é a única fonte da lista (os
// seletores, os filtros e a ordem das turmas saem daqui). Mudam raramente,
// então ficam em cache por um bom tempo.
export function useGetLevels() {
  return useQuery({
    queryKey: queryKeys.levels.all,
    queryFn: getLevels,
    staleTime: 10 * 60 * 1000,
  });
}
