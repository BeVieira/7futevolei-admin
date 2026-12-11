import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClassLevel } from "@domain/aula/types";
import { studentService } from "@domain/student/service";
import { Student } from "@domain/student/types";
import { queryKeys } from "@domain/queryKeys";
import { toActionError } from "@utils";

type Vars = { student: Pick<Student, "id">; level: ClassLevel | null };

async function setStudentLevel({ student, level }: Vars) {
  try {
    return await studentService.setStudentLevel(student, level);
  } catch (err) {
    throw toActionError(err, "Erro ao salvar o nível");
  }
}

// Classifica um aluno. Atualiza a lista na hora (um toque no nível já
// reflete na tela) e, se der erro, volta como estava. Dar o nível coloca nas
// turmas as inscrições que aguardavam nível, então os horários recarregam.
export function useSetStudentLevel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setStudentLevel,
    onMutate: async ({ student, level }: Vars) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.students.all });
      const previous = queryClient.getQueryData<Student[]>(
        queryKeys.students.all,
      );
      queryClient.setQueryData<Student[]>(queryKeys.students.all, current =>
        current?.map(s =>
          s.id === student.id ? { ...s, level } : s,
        ),
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.students.all, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.students.all });
      // O admin pode ter classificado a própria conta: `me.level` é o que o
      // card da aula usa pra liberar ou bloquear a inscrição.
      queryClient.invalidateQueries({ queryKey: queryKeys.auth.me });
      queryClient.invalidateQueries({ queryKey: queryKeys.timeSlots.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.timeSlots.allDetails,
      });
    },
  });
}
