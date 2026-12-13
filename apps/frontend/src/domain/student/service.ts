import { Level } from "@domain/level/types";
import { studentApi } from "./api";
import { Side } from "@domain/enrollment/types";
import { Student, StudentLevelFilter } from "./types";

function listStudents(search?: string) {
  return studentApi.listStudents(search);
}

function setStudentLevel(student: Pick<Student, "id">, levelId: number | null) {
  return studentApi.setStudentLevel(student, levelId);
}

function createGuest(guest: {
  name: string;
  side: Side;
  levelId: number | null;
}) {
  return studentApi.createGuest(guest);
}

function matchesLevelFilter(
  student: Student,
  filter: StudentLevelFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "none") return student.level === null;
  return student.level?.id === filter;
}

// Quantos alunos em cada filtro (os chips da tela "Alunos").
function countByLevelFilter(
  students: Student[],
  levels: Level[],
): Map<StudentLevelFilter, number> {
  const counts = new Map<StudentLevelFilter, number>([
    ["all", students.length],
    ["none", 0],
    ...levels.map((level): [StudentLevelFilter, number] => [level.id, 0]),
  ]);
  for (const student of students) {
    const key = student.level?.id ?? "none";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// Sem nível: quem jogou mais recentemente primeiro (é quem o admin lembra
// de ter visto em quadra). Nos outros filtros, a ordem alfabética da API.
function sortForLevelFilter(
  students: Student[],
  filter: StudentLevelFilter,
): Student[] {
  if (filter !== "none") return students;
  return [...students].sort((a, b) =>
    (b.lastEnrolledAt ?? "").localeCompare(a.lastEnrolledAt ?? ""),
  );
}

// Filtro por pedaço do nome, sem diferenciar maiúsculas nem acento — a lista
// inteira já está no aparelho.
function matchesNameSearch(student: Student, search: string): boolean {
  return normalizeName(student.name).includes(normalizeName(search));
}

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function studentLevelLabel(level: Level | null): string {
  return level?.name ?? "Sem nível";
}

export const studentService = {
  listStudents,
  setStudentLevel,
  createGuest,
  matchesLevelFilter,
  countByLevelFilter,
  sortForLevelFilter,
  matchesNameSearch,
  studentLevelLabel,
};
