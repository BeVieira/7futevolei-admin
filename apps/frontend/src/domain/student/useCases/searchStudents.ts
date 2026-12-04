import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { studentService } from "@domain/student/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

const MIN_SEARCH_LENGTH = 2;

async function searchStudents(search: string) {
  try {
    return await studentService.listStudents(search);
  } catch (err) {
    throw toActionError(err, "Erro ao buscar alunos");
  }
}

// Admin escolhendo quem inscrever: busca contas e convidados por nome (ou
// e-mail inteiro da conta). Só busca a partir de 2 caracteres; enquanto a
// próxima busca não chega, a lista anterior continua na tela.
export function useSearchStudents(search: string) {
  const trimmed = search.trim();
  return useQuery({
    queryKey: queryKeys.students.search(trimmed),
    queryFn: () => searchStudents(trimmed),
    enabled: trimmed.length >= MIN_SEARCH_LENGTH,
    placeholderData: keepPreviousData,
  });
}
