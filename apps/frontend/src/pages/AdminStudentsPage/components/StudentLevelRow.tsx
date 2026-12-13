import { Avatar } from "@components";
import {
  Level,
  Student,
  enrollmentService,
  levelService,
  useGetLevels,
  useSetStudentLevel,
} from "@domain";
import { formatShortDate } from "@utils";

type Props = {
  student: Student;
  // Avisa a lista que este aluno acabou de ser classificado (ela o mantém
  // visível mesmo que saia do filtro atual).
  onLevelChosen?: () => void;
};

// Rótulo curto (pelo nome do nível) pra caber os botões numa linha no
// celular. Nível sem abreviação aqui mostra o nome inteiro.
const SHORT_LABELS: Record<string, string> = {
  Iniciante: "Inic.",
  Intermediário: "Interm.",
  "Avançado A": "Avanç. A",
  "Avançado B": "Avanç. B",
};

// Uma pessoa na lista "Alunos": quem é e o nível em três botões — um toque
// classifica (salva na hora). Tocar no nível já marcado volta pra "sem
// nível".
export function StudentLevelRow({ student, onLevelChosen }: Props) {
  const setLevelMutation = useSetStudentLevel();
  const { data: levels = [] } = useGetLevels();

  function choose(level: Level) {
    onLevelChosen?.();
    setLevelMutation.mutate({
      student,
      level: levelService.isSameLevel(student.level, level) ? null : level,
    });
  }

  const details = [
    student.lastEnrolledAt
      ? `última aula ${formatShortDate(student.lastEnrolledAt)}`
      : "nunca se inscreveu",
    student.side ? enrollmentService.sideLabel(student.side) : null,
    student.phone,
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
        className="grid flex-none gap-1 rounded-md bg-raised p-1 sm:w-96"
        style={{
          gridTemplateColumns: `repeat(${levels.length}, minmax(0, 1fr))`,
        }}
      >
        {levels.map(level => {
          const selected = levelService.isSameLevel(student.level, level);
          return (
            <button
              key={level.id}
              type="button"
              aria-pressed={selected}
              title={level.name}
              onClick={() => choose(level)}
              className={`min-h-[40px] rounded px-2 py-2 text-sm font-medium transition-colors ${
                selected
                  ? "bg-accent text-white"
                  : "text-muted hover:bg-card hover:text-ink"
              }`}
            >
              <span className="sm:hidden">
                {SHORT_LABELS[level.name] ?? level.name}
              </span>
              <span className="hidden sm:inline">{level.name}</span>
            </button>
          );
        })}
      </div>
    </li>
  );
}
