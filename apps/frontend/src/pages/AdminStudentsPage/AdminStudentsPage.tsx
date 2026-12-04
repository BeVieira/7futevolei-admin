import { useMemo, useState } from "react";
import { DuplicateSuggestions } from "./components/DuplicateSuggestions";
import { StudentLevelRow } from "./components/StudentLevelRow";
import { AdminTabs, Card } from "@components";
import {
  CLASS_LEVELS,
  StudentLevelFilter,
  studentService,
  useGetStudents,
} from "@domain";

const FILTERS: { key: StudentLevelFilter; label: string }[] = [
  { key: "none", label: "Sem nível" },
  ...CLASS_LEVELS.map(level => ({ key: level, label: level })),
  { key: "all", label: "Todos" },
];

// "Alunos": contas e convidados numa lista só, pra o admin dar o nível de
// cada um — uma vez por pessoa. Abre em "Sem nível" (quem jogou mais
// recentemente primeiro): é a fila do que falta classificar.
export function AdminStudentsPage() {
  const [filter, setFilter] = useState<StudentLevelFilter>("none");
  const [search, setSearch] = useState("");
  // Quem foi classificado agora continua na lista atual (mesmo saindo do
  // filtro) até trocar de filtro ou de busca — dá pra ver o que foi marcado
  // e corrigir um toque errado.
  const [pinnedKeys, setPinnedKeys] = useState<Set<string>>(() => new Set());

  const { data: students = [], isLoading, isError, error } = useGetStudents();

  const counts = useMemo(
    () => studentService.countByLevelFilter(students),
    [students],
  );

  const visible = useMemo(() => {
    const matching = students.filter(
      student =>
        (pinnedKeys.has(studentService.studentKey(student)) ||
          studentService.matchesLevelFilter(student, filter)) &&
        studentService.matchesNameSearch(student, search),
    );
    return studentService.sortForLevelFilter(matching, filter);
  }, [students, filter, search, pinnedKeys]);

  function changeFilter(next: StudentLevelFilter) {
    setFilter(next);
    setPinnedKeys(new Set());
  }

  function changeSearch(next: string) {
    setSearch(next);
    setPinnedKeys(new Set());
  }

  function pin(key: string) {
    setPinnedKeys(prev => (prev.has(key) ? prev : new Set(prev).add(key)));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[32px]">
          Admin
        </h1>
        <AdminTabs />
      </div>

      <div className="flex flex-col gap-3">
        <input
          type="search"
          value={search}
          onChange={e => changeSearch(e.target.value)}
          placeholder="Buscar pelo nome"
          aria-label="Buscar aluno pelo nome"
          className="field text-base sm:max-w-sm"
        />
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex min-w-max gap-2">
            {FILTERS.map(({ key, label }) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => changeFilter(key)}
                  className={`num flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors ${
                    active
                      ? "border-accent bg-accent text-white"
                      : key === "none" && counts.none > 0
                        ? "border-warning-border bg-warning-bg text-warning-ink"
                        : "border-control bg-card text-muted hover:text-ink"
                  }`}
                >
                  {label}
                  <span className={active ? "text-white/80" : ""}>
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <DuplicateSuggestions students={students} />

      {isLoading && <p className="text-sm text-muted">Carregando...</p>}
      {isError && <p className="text-sm text-negative">{error.message}</p>}

      {!isLoading && !isError && visible.length === 0 && (
        <p className="rounded-lg border border-dashed border-control px-4 py-6 text-center text-sm text-muted">
          {filter === "none" && !search
            ? "Todo mundo já tem nível."
            : "Ninguém por aqui."}
        </p>
      )}

      {visible.length > 0 && (
        <Card className="py-1">
          <ul className="flex flex-col divide-y divide-rule">
            {visible.map(student => {
              const key = studentService.studentKey(student);
              return (
                <StudentLevelRow
                  key={key}
                  student={student}
                  onLevelChosen={() => pin(key)}
                />
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
