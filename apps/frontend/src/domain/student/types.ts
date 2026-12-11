import { ClassLevel } from "@domain/aula/types";
import { Side } from "@domain/enrollment/types";

// Um aluno na visão do admin (GET /students): uma conta. `side` null = conta
// que ainda não escolheu o lado (não dá pra inscrever); `level` null = sem
// nível; `phone` é o celular mascarado, só de conta por celular.
export type Student = {
  id: number;
  name: string;
  photoUrl: string | null;
  side: Side | null;
  level: ClassLevel | null;
  phone: string | null;
  // Dia do último horário em que se inscreveu (YYYY-MM-DD).
  lastEnrolledAt: string | null;
};

// Filtro da tela "Alunos": um nível, "sem nível" ou todos.
export type StudentLevelFilter = ClassLevel | "none" | "all";
