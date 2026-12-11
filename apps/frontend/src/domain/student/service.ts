import { CLASS_LEVELS, ClassLevel } from "@domain/aula/types";
import { studentApi } from "./api";
import { Side } from "@domain/enrollment/types";
import { Student, StudentLevelFilter } from "./types";

function listStudents(search?: string) {
  return studentApi.listStudents(search);
}

function setStudentLevel(
  student: Pick<Student, "id">,
  level: ClassLevel | null,
) {
  return studentApi.setStudentLevel(student, level);
}

function createGuest(guest: {
  name: string;
  side: Side;
  level: ClassLevel | null;
}) {
  return studentApi.createGuest(guest);
}

function matchesLevelFilter(
  student: Student,
  filter: StudentLevelFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "none") return student.level === null;
  return student.level === filter;
}

// Quantos alunos em cada filtro (os chips da tela "Alunos").
function countByLevelFilter(
  students: Student[],
): Record<StudentLevelFilter, number> {
  const counts = {
    all: students.length,
    none: 0,
    ...Object.fromEntries(CLASS_LEVELS.map(level => [level, 0])),
  } as Record<StudentLevelFilter, number>;
  for (const student of students) {
    counts[student.level ?? "none"]++;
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

function studentLevelLabel(level: ClassLevel | null): string {
  return level ?? "Sem nível";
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
