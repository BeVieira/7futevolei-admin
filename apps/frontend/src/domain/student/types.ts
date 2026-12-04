import { ClassLevel } from "@domain/aula/types";
import { Side } from "@domain/enrollment/types";

// Um aluno na visão do admin (GET /students): uma conta (`kind: "user"`) ou
// um convidado cadastrado (`kind: "guest"`). `side` null = conta que ainda
// não escolheu o lado (não dá pra inscrever); `level` null = sem nível.
export type Student = {
  kind: "user" | "guest";
  id: number;
  name: string;
  photoUrl: string | null;
  side: Side | null;
  level: ClassLevel | null;
  // Dia do último horário em que se inscreveu (YYYY-MM-DD).
  lastEnrolledAt: string | null;
};

// Filtro da tela "Alunos": um nível, "sem nível" ou todos.
export type StudentLevelFilter = ClassLevel | "none" | "all";

// Duas pessoas que parecem ser a mesma (mesmo nome): `guest` é o convidado
// que seria juntado em `into` (uma conta, ou o convidado mais completo).
export type StudentDuplicate = {
  key: string;
  guest: Student;
  into: Student;
};
