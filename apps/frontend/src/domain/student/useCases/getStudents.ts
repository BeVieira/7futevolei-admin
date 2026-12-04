import { useQuery } from "@tanstack/react-query";
import { studentService } from "@domain/student/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

async function getStudents() {
  try {
    return await studentService.listStudents();
  } catch (err) {
    throw toActionError(err, "Erro ao carregar os alunos");
  }
}

// Todos os alunos (contas + convidados), pra tela "Alunos" filtrar e
// classificar no aparelho.
export function useGetStudents() {
  return useQuery({
    queryKey: queryKeys.students.all,
    queryFn: getStudents,
  });
}
