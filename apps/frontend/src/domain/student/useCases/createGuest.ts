import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClassLevel } from "@domain/aula/types";
import { Side } from "@domain/enrollment/types";
import { studentService } from "@domain/student/service";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

type Vars = { name: string; side: Side; level: ClassLevel | null };

async function createGuest(guest: Vars) {
  try {
    return await studentService.createGuest(guest);
  } catch (err) {
    throw toActionError(err, "Erro ao cadastrar o convidado");
  }
}

// Admin cadastra um convidado (conta sem login, só um apelido). A lista de
// alunos recarrega pra ele aparecer na busca de quem inscrever.
export function useCreateGuest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGuest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.students.all });
    },
  });
}
