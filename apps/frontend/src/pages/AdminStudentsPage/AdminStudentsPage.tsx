import { useMemo, useState } from "react";
import { StudentLevelRow } from "./components/StudentLevelRow";
import { AdminTabs, Card } from "@components";
import {
  StudentLevelFilter,
  studentService,
  useGetLevels,
  useGetStudents,
} from "@domain";

// "Alunos": as contas numa lista só, pra o admin dar o nível de cada um —
// uma vez por pessoa. Abre em "Sem nível" (quem jogou mais
// recentemente primeiro): é a fila do que falta classificar.
export function AdminStudentsPage() {
  const [filter, setFilter] = useState<StudentLevelFilter>("none");
  const [search, setSearch] = useState("");
  // Quem foi classificado agora continua na lista atual (mesmo saindo do
  // filtro) até trocar de filtro ou de busca — dá pra ver o que foi marcado
  // e corrigir um toque errado.
  const [pinnedIds, setPinnedIds] = useState<Set<number>>(() => new Set());

  const { data: students = [], isLoading, isError, error } = useGetStudents();
  const { data: levels = [] } = useGetLevels();

  // Sem nível, um chip por nível (na ordem da API) e todos.
  const filters: { key: StudentLevelFilter; label: string }[] = [
    { key: "none", label: "Sem nível" },
    ...levels.map(level => ({ key: level.id, label: level.name })),
    { key: "all", label: "Todos" },
  ];

  const counts = useMemo(
    () => studentService.countByLevelFilter(students, levels),
    [students, levels],
  );

  const visible = useMemo(() => {
    const matching = students.filter(
      student =>
        (pinnedIds.has(student.id) ||
          studentService.matchesLevelFilter(student, filter)) &&
        studentService.matchesNameSearch(student, search),
    );
    return studentService.sortForLevelFilter(matching, filter);
  }, [students, filter, search, pinnedIds]);

  function changeFilter(next: StudentLevelFilter) {
    setFilter(next);
    setPinnedIds(new Set());
  }

  function changeSearch(next: string) {
    setSearch(next);
    setPinnedIds(new Set());
  }

  function pin(id: number) {
    setPinnedIds(prev => (prev.has(id) ? prev : new Set(prev).add(id)));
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
            {filters.map(({ key, label }) => {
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
                      : key === "none" && (counts.get("none") ?? 0) > 0
                        ? "border-warning-border bg-warning-bg text-warning-ink"
                        : "border-control bg-card text-muted hover:text-ink"
                  }`}
                >
                  {label}
                  <span className={active ? "text-white/80" : ""}>
                    {counts.get(key) ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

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
            {visible.map(student => (
              <StudentLevelRow
                key={student.id}
                student={student}
                onLevelChosen={() => pin(student.id)}
              />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
