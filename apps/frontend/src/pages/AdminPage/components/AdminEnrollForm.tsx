import { FormEvent, useEffect, useState } from "react";
import { Avatar, Button, GuestBadge, LevelBadge } from "@components";
import {
  AdminEnrollee,
  CLASS_LEVELS,
  ClassLevel,
  aulaService,
  Side,
  Student,
  enrollmentService,
  studentService,
  useSearchStudents,
} from "@domain";

// O que o admin escolheu: o payload da inscrição e, se escolheu alguém da
// busca, o aluno (nome/foto/lado/nível — o rascunho exibe).
export type AdminEnrollChoice = {
  enrollee: AdminEnrollee;
  student: Student | null;
};

type Props = {
  // Prefixo dos `name` dos radios — único por horário na tela.
  formId: string;
  sideCapacity: number;
  leftCount: number;
  rightCount: number;
  // Quem usa decide o que "inscrever" faz: no horário postado chama a API,
  // no rascunho só acrescenta no horário local. Fechar depois do sucesso
  // também é com quem usa.
  onSubmit: (choice: AdminEnrollChoice) => void;
  onClose: () => void;
  isPending?: boolean;
  error?: string | null;
};

type Mode = "search" | "newGuest";

// Espera o admin parar de digitar antes de buscar, pra não disparar uma
// busca por tecla.
const SEARCH_DEBOUNCE_MS = 300;

// Admin inscrevendo alguém: busca contas e convidados já cadastrados (por
// nome, ou e-mail completo da conta) — o convidado volta com o nível e o
// lado que já tem — ou cria um convidado novo pelo nome. Conta entra no
// lado do perfil; convidado, no lado escolhido aqui.
export function AdminEnrollForm({
  formId,
  sideCapacity,
  leftCount,
  rightCount,
  onSubmit,
  onClose,
  isPending = false,
  error = null,
}: Props) {
  const [mode, setMode] = useState<Mode>("search");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Student | null>(null);
  const [guestName, setGuestName] = useState("");
  const [side, setSide] = useState<Side | "">("");
  // Nível do convidado novo, se o admin já souber ("" = sem nível: a
  // inscrição fica aguardando nível).
  const [newGuestLevel, setNewGuestLevel] = useState<ClassLevel | "">("");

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

  function select(student: Student) {
    setSelected(student);
    setSide(student.kind === "guest" ? (student.side ?? "") : "");
  }

  function startNewGuest() {
    setMode("newGuest");
    setGuestName(searchInput.trim());
    setSide("");
  }

  const enrollee: AdminEnrollee | null =
    mode === "newGuest"
      ? guestName.trim() && side
        ? {
            guestName: guestName.trim(),
            side,
            level: newGuestLevel === "" ? null : newGuestLevel,
          }
        : null
      : !selected
        ? null
        : selected.kind === "user"
          ? selected.side
            ? { userId: selected.id }
            : null
          : side
            ? { guestId: selected.id, side }
            : null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!enrollee) return;
    onSubmit({
      enrollee,
      student:
        mode === "search" && selected
          ? { ...selected, side: side || selected.side }
          : null,
    });
  }

  const choosingSide =
    mode === "newGuest" || (selected !== null && selected.kind === "guest");

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-md bg-background p-3"
    >
      {mode === "newGuest" ? (
        <div className="flex flex-col gap-1">
          <input
            autoFocus
            required
            maxLength={100}
            value={guestName}
            onChange={e => setGuestName(e.target.value)}
            placeholder="Nome do convidado novo"
            aria-label="Nome do convidado novo"
            className="field"
          />
          <select
            value={newGuestLevel}
            onChange={e =>
              setNewGuestLevel(
                aulaService.isClassLevel(e.target.value) ? e.target.value : "",
              )
            }
            aria-label="Nível do convidado novo"
            className="field"
          >
            <option value="">Sem nível (fica aguardando nível)</option>
            {CLASS_LEVELS.map(level => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setMode("search")}
            className="text-action self-start text-ink"
          >
            Voltar pra busca
          </button>
        </div>
      ) : selected ? (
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
                {selected.kind === "guest" && <GuestBadge />}
                <LevelBadge level={selected.level} />
              </span>
              {selected.kind === "user" &&
                (selected.side ? (
                  <span className="text-xs text-muted">
                    Lado{" "}
                    {enrollmentService.sideLabel(selected.side).toLowerCase()}
                  </span>
                ) : (
                  <span className="text-xs text-negative">
                    Ainda não escolheu o lado no perfil — peça pra escolher
                    antes de inscrever.
                  </span>
                ))}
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
            placeholder="Buscar aluno ou convidado"
            aria-label="Buscar aluno ou convidado"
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
                <li key={studentService.studentKey(student)}>
                  <button
                    type="button"
                    onClick={() => select(student)}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-background"
                  >
                    <Avatar
                      name={student.name}
                      photoUrl={student.photoUrl}
                      className="h-6 w-6 text-xs"
                    />
                    <span className="min-w-0 flex-1 truncate text-ink">
                      {student.name}
                    </span>
                    {student.kind === "guest" && <GuestBadge />}
                    <LevelBadge level={student.level} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={startNewGuest}
            className="text-action self-start text-accent-ink"
          >
            + Convidado novo
          </button>
        </div>
      )}

      {choosingSide && (
        <div className="grid grid-cols-2 gap-2">
          {(["LEFT", "RIGHT"] as const).map(option => {
            const count = option === "LEFT" ? leftCount : rightCount;
            return (
              <label key={option} className="option num">
                <input
                  type="radio"
                  name={`add-side-${formId}`}
                  value={option}
                  required
                  checked={side === option}
                  onChange={() => setSide(option)}
                />
                {enrollmentService.sideLabel(option)} ({count}/{sideCapacity}
                {count >= sideCapacity ? " — espera" : ""})
              </label>
            );
          })}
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
