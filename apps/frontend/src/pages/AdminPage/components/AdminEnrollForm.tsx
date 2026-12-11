import { FormEvent, useEffect, useState } from "react";
import { Avatar, Button, LevelBadge } from "@components";
import {
  AdminEnrollee,
  Student,
  enrollmentService,
  useSearchStudents,
} from "@domain";

// O que o admin escolheu: o payload da inscrição e, se escolheu alguém da
// busca, o aluno (nome/foto/lado/nível — o rascunho exibe).
export type AdminEnrollChoice = {
  enrollee: AdminEnrollee;
  student: Student | null;
};

type Props = {
  // Quem usa decide o que "inscrever" faz: no horário postado chama a API,
  // no rascunho só acrescenta no horário local. Fechar depois do sucesso
  // também é com quem usa.
  onSubmit: (choice: AdminEnrollChoice) => void;
  onClose: () => void;
  isPending?: boolean;
  error?: string | null;
};

// Espera o admin parar de digitar antes de buscar, pra não disparar uma
// busca por tecla.
const SEARCH_DEBOUNCE_MS = 300;

// Admin inscrevendo alguém: busca as contas (por nome, e-mail ou celular
// completos) e escolhe uma. A conta entra no lado do perfil dela.
export function AdminEnrollForm({
  onSubmit,
  onClose,
  isPending = false,
  error = null,
}: Props) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Student | null>(null);

  const {
    data: results = [],
    isFetching: searching,
    isError: searchFailed,
    error: searchError,
  } = useSearchStudents(search);

  useEffect(() => {
    const timeout = setTimeout(
      () => setSearch(searchInput),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timeout);
  }, [searchInput]);

  // Conta sem lado no perfil não dá pra inscrever.
  const enrollee: AdminEnrollee | null =
    selected && selected.side ? { userId: selected.id } : null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!enrollee) return;
    onSubmit({ enrollee, student: selected });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-md bg-background p-3"
    >
      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-card px-3 py-2">
          <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
            <Avatar
              name={selected.name}
              photoUrl={selected.photoUrl}
              className="h-6 w-6 text-xs"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="truncate font-medium">{selected.name}</span>
                <LevelBadge level={selected.level} />
              </span>
              {selected.side ? (
                <span className="text-xs text-muted">
                  Lado{" "}
                  {enrollmentService.sideLabel(selected.side).toLowerCase()}
                </span>
              ) : (
                <span className="text-xs text-negative">
                  Ainda não escolheu o lado no perfil — peça pra escolher antes
                  de inscrever.
                </span>
              )}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="text-action shrink-0 text-ink"
          >
            Trocar
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <input
            autoFocus
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            placeholder="Buscar aluno"
            aria-label="Buscar aluno"
            className="field"
          />
          {searchFailed && (
            <p className="text-xs text-negative">{searchError.message}</p>
          )}
          {search.trim().length >= 2 &&
            !searching &&
            !searchFailed &&
            results.length === 0 && (
              <p className="text-xs text-muted">Ninguém encontrado.</p>
            )}
          {results.length > 0 && (
            <ul className="flex max-h-56 flex-col divide-y divide-rule overflow-y-auto rounded-md border border-line bg-card">
              {results.map(student => (
                <li key={student.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(student)}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-background"
                  >
                    <Avatar
                      name={student.name}
                      photoUrl={student.photoUrl}
                      className="h-6 w-6 text-xs"
                    />
                    <span className="min-w-0 flex-1 truncate text-ink">
                      {student.name}
                      {student.phone && (
                        <span className="ml-2 text-xs text-muted">
                          {student.phone}
                        </span>
                      )}
                    </span>
                    <LevelBadge level={student.level} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && <p className="text-sm text-negative">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" disabled={!enrollee || isPending}>
          Inscrever
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          disabled={isPending}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
