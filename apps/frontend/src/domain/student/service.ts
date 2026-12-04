import { CLASS_LEVELS, ClassLevel } from "@domain/aula/types";
import { studentApi } from "./api";
import { Student, StudentDuplicate, StudentLevelFilter } from "./types";

// Pares que o admin disse que não são a mesma pessoa ("Não é a mesma").
const DISMISSED_DUPLICATES_KEY = "7futevolei:dismissed-student-duplicates";

function listStudents(search?: string) {
  return studentApi.listStudents(search);
}

function setStudentLevel(
  student: Pick<Student, "kind" | "id">,
  level: ClassLevel | null,
) {
  return studentApi.setStudentLevel(student, level);
}

// Chave única na lista: conta e convidado podem ter o mesmo id.
function studentKey(student: Pick<Student, "kind" | "id">): string {
  return `${student.kind}-${student.id}`;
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

function mergeGuest(guestId: number, into: Pick<Student, "kind" | "id">) {
  return studentApi.mergeGuest(guestId, into);
}

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

// "João da Silva" e "joao silva" batem: primeiro + último nome, sem acento
// nem maiúscula. Nome de uma palavra só ("João") precisa bater inteiro.
function nameKey(name: string): string {
  const parts = normalizeName(name).split(" ").filter(Boolean);
  return parts.length > 1
    ? `${parts[0]} ${parts[parts.length - 1]}`
    : (parts[0] ?? "");
}

// Quem fica quando dois convidados são a mesma pessoa: o que tem nível;
// empate, o que jogou mais recentemente.
function isMoreComplete(a: Student, b: Student): boolean {
  if ((a.level === null) !== (b.level === null)) return a.level !== null;
  return (a.lastEnrolledAt ?? "") >= (b.lastEnrolledAt ?? "");
}

function readDismissedDuplicates(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(DISMISSED_DUPLICATES_KEY) ?? "[]",
    );
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((k): k is string => typeof k === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function dismissDuplicate(key: string): void {
  try {
    const keys = readDismissedDuplicates().add(key);
    localStorage.setItem(DISMISSED_DUPLICATES_KEY, JSON.stringify([...keys]));
  } catch {
    // Sem storage, a sugestão volta na próxima visita.
  }
}

/**
 * Possíveis duplicados: um convidado com o mesmo nome (primeiro + último,
 * sem acento) de outra pessoa. Conta com o mesmo nome de outra conta não
 * entra — só convidado pode ser juntado. O convidado vai pra dentro da
 * conta; entre dois convidados, o menos completo vai pro mais completo.
 * Pares descartados pelo admin ("Não é a mesma") ficam de fora.
 */
function findPossibleDuplicates(students: Student[]): StudentDuplicate[] {
  const dismissed = readDismissedDuplicates();
  const byName = new Map<string, Student[]>();
  for (const student of students) {
    const key = nameKey(student.name);
    if (!key) continue;
    byName.set(key, [...(byName.get(key) ?? []), student]);
  }

  const duplicates: StudentDuplicate[] = [];
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    for (const guest of group.filter(s => s.kind === "guest")) {
      const into = group
        .filter(other => other !== guest)
        .find(
          other =>
            other.kind === "user" ||
            (!group.some(s => s.kind === "user") &&
              isMoreComplete(other, guest)),
        );
      if (!into) continue;
      const key = `${studentKey(guest)}>${studentKey(into)}`;
      if (!dismissed.has(key)) duplicates.push({ key, guest, into });
    }
  }
  return duplicates;
}

function studentLevelLabel(level: ClassLevel | null): string {
  return level ?? "Sem nível";
}

export const studentService = {
  listStudents,
  setStudentLevel,
  studentKey,
  matchesLevelFilter,
  countByLevelFilter,
  sortForLevelFilter,
  matchesNameSearch,
  studentLevelLabel,
  mergeGuest,
  findPossibleDuplicates,
  dismissDuplicate,
};
