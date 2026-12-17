import { FormEvent, useEffect, useState } from "react";
import { Avatar, Button, PillGlide } from "@components";
import {
  AdminEnrollee,
  Level,
  Side,
  Student,
  aulaService,
  enrollmentService,
  levelService,
  userService,
  useCreateGuest,
  useGetLevels,
  useSearchStudents,
} from "@domain";

// O que o admin escolheu: o payload da inscrição e, se escolheu alguém da
// busca, o aluno (nome/foto/lado/nível — o rascunho exibe).
export type AdminEnrollChoice = {
  enrollee: AdminEnrollee;
  student: Student | null;
  // A turma (nível) escolhida no seletor; só vem quando havia o que escolher.
  courtLevelId?: number;
};

type Props = {
  // Quem usa decide o que "inscrever" faz: no horário postado chama a API,
  // no rascunho só acrescenta no horário local. Fechar depois do sucesso
  // também é com quem usa.
  onSubmit: (choice: AdminEnrollChoice) => void;
  onClose: () => void;
  // Turmas do horário. Com elas, quem tem `canJoinLowerLevels` e mais de uma
  // turma onde entrar escolhe em qual entra (só no horário postado: o
  // rascunho sempre põe na turma do próprio nível).
  courts?: { classLevel: Level }[];
  isPending?: boolean;
  error?: string | null;
};

// Espera o admin parar de digitar antes de buscar, pra não disparar uma
// busca por tecla.
const SEARCH_DEBOUNCE_MS = 300;

const SIDES: Side[] = ["LEFT", "RIGHT"];

// Admin inscrevendo alguém: busca as contas (por nome, e-mail ou celular
// completos) e escolhe uma. A conta entra no lado do perfil dela. Quem não
// usa o sistema (convidado) é cadastrado ali mesmo, só com um apelido.
export function AdminEnrollForm({
  onSubmit,
  onClose,
  courts,
  isPending = false,
  error = null,
}: Props) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Student | null>(null);
  const [creatingGuest, setCreatingGuest] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestSide, setGuestSide] = useState<Side | "">("");
  const [guestLevelId, setGuestLevelId] = useState<number | null>(null);
  const [chosenCourtLevelId, setChosenCourtLevelId] = useState<number | null>(
    null,
  );
  const { data: levels = [] } = useGetLevels();
  const createGuestMutation = useCreateGuest();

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

  // Quem pode escolher a turma: nível com `canJoinLowerLevels` e mais de uma
  // turma do horário onde entra. A marcada de início é a do próprio nível
  // (a que o backend usa quando o admin não escolhe).
  const courtOptions =
    courts && selected?.level?.canJoinLowerLevels
      ? aulaService.courtLevelsOpenTo(courts, selected.level)
      : [];
  const courtChoice =
    selected?.level && courtOptions.length > 1
      ? (courtOptions.find(level => level.id === chosenCourtLevelId) ??
        courtOptions.find(level => level.id === selected.level?.id) ??
        courtOptions[courtOptions.length - 1])
      : null;

  const canCreateGuest =
    userService.isValidName(guestName) &&
    guestSide !== "" &&
    !createGuestMutation.isPending;

  function startGuest() {
    setGuestName(searchInput.trim());
    setCreatingGuest(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (creatingGuest) {
      if (!canCreateGuest || !guestSide) return;
      createGuestMutation.mutate(
        {
          name: guestName.trim(),
          side: guestSide,
          levelId: guestLevelId,
        },
        {
          onSuccess: guest => {
            setSelected(guest);
            setCreatingGuest(false);
          },
        },
      );
      return;
    }
    if (!enrollee) return;
    onSubmit({
      enrollee,
      student: selected,
      ...(courtChoice ? { courtLevelId: courtChoice.id } : {}),
    });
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
            onClick={() => {
              setSelected(null);
              setChosenCourtLevelId(null);
            }}
            className="text-action shrink-0 text-ink"
          >
            Trocar
          </button>
        </div>
      ) : creatingGuest ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="guest-name"
              className="text-sm font-medium text-ink"
            >
              Apelido do convidado
            </label>
            <input
              id="guest-name"
              autoFocus
              required
              maxLength={userService.MAX_NAME_LENGTH}
              value={guestName}
              onChange={e => setGuestName(e.target.value)}
              className="field text-base"
            />
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium text-ink">Lado</legend>
            <div className="grid grid-cols-2 gap-2">
              {SIDES.map(option => (
                <label key={option} className="option">
                  <input
                    type="radio"
                    name="guest-side"
                    checked={guestSide === option}
                    onChange={() => setGuestSide(option)}
                  />
                  {enrollmentService.sideLabel(option)}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="guest-level"
              className="text-sm font-medium text-ink"
            >
              Nível
            </label>
            <select
              id="guest-level"
              value={guestLevelId ?? ""}
              onChange={e => {
                const value = e.target.value;
                setGuestLevelId(value === "" ? null : Number(value));
              }}
              className="field text-base"
            >
              <option value="">Sem nível</option>
              {levels.map(level => (
                <option key={level.id} value={level.id}>
                  {level.name}
                </option>
              ))}
            </select>
          </div>

          {createGuestMutation.isError && (
            <p className="text-sm text-negative">
              {createGuestMutation.error.message}
            </p>
          )}

          <button
            type="button"
            onClick={() => setCreatingGuest(false)}
            className="text-action self-start text-ink"
          >
            Voltar à busca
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
          {search.trim().length >= 2 && !searching && !searchFailed && (
            <button
              type="button"
              onClick={startGuest}
              className="text-action self-start text-ink"
            >
              Cadastrar convidado
            </button>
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
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {selected && courtChoice && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-ink">
            Em qual turma {selected.name} entra?
          </p>
          <PillGlide
            label="Turma"
            options={courtOptions.map(level => ({
              key: String(level.id),
              label: level.name,
              shortLabel: levelService.shortLevelName(level),
            }))}
            value={String(courtChoice.id)}
            onChange={key => setChosenCourtLevelId(Number(key))}
            disabled={isPending}
          />
        </div>
      )}

      {error && <p className="text-sm text-negative">{error}</p>}

      <div className="flex gap-2">
        {creatingGuest ? (
          <Button type="submit" disabled={!canCreateGuest}>
            Cadastrar
          </Button>
        ) : (
          <Button type="submit" disabled={!enrollee || isPending}>
            Inscrever
          </Button>
        )}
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
