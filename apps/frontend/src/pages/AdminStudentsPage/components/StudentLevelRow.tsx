import { Avatar, GuestBadge } from "@components";
import {
  CLASS_LEVELS,
  ClassLevel,
  Student,
  enrollmentService,
  useSetStudentLevel,
} from "@domain";
import { formatShortDate } from "@utils";

type Props = {
  student: Student;
  // Avisa a lista que este aluno acabou de ser classificado (ela o mantém
  // visível mesmo que saia do filtro atual).
  onLevelChosen?: () => void;
};

// Rótulo curto pra caber os três botões numa linha no celular.
const SHORT_LABELS: Record<ClassLevel, string> = {
  Iniciante: "Inic.",
  Intermediário: "Interm.",
  Avançado: "Avanç.",
};

// Uma pessoa na lista "Alunos": quem é e o nível em três botões — um toque
// classifica (salva na hora). Tocar no nível já marcado volta pra "sem
// nível".
export function StudentLevelRow({ student, onLevelChosen }: Props) {
  const setLevelMutation = useSetStudentLevel();

  function choose(level: ClassLevel) {
    onLevelChosen?.();
    setLevelMutation.mutate({
      student,
      level: student.level === level ? null : level,
    });
  }

  const details = [
    student.lastEnrolledAt
      ? `última aula ${formatShortDate(student.lastEnrolledAt)}`
      : "nunca se inscreveu",
    student.side ? enrollmentService.sideLabel(student.side) : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          name={student.name}
          photoUrl={student.photoUrl}
          className="h-9 w-9 flex-none text-sm"
        />
        <div className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium text-ink">
              {student.name}
            </span>
            {student.kind === "guest" && <GuestBadge />}
          </span>
          <span className="num truncate text-xs text-muted">
            {details.join(" · ")}
          </span>
          {setLevelMutation.isError && (
            <span className="text-xs text-negative">
              {setLevelMutation.error.message}
            </span>
          )}
        </div>
      </div>

      <div
        role="group"
        aria-label={`Nível de ${student.name}`}
        className="grid flex-none grid-cols-3 gap-1 rounded-md bg-raised p-1 sm:w-72"
      >
        {CLASS_LEVELS.map(level => {
          const selected = student.level === level;
          return (
            <button
              key={level}
              type="button"
              aria-pressed={selected}
              title={level}
              onClick={() => choose(level)}
              className={`min-h-[40px] rounded px-2 py-2 text-sm font-medium transition-colors ${
                selected
                  ? "bg-accent text-white"
                  : "text-muted hover:bg-card hover:text-ink"
              }`}
            >
              <span className="sm:hidden">{SHORT_LABELS[level]}</span>
              <span className="hidden sm:inline">{level}</span>
            </button>
          );
        })}
      </div>
    </li>
  );
}
