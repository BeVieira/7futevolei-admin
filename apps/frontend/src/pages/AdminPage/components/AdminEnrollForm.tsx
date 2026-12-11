import { FormEvent, useEffect, useState } from "react";
import { Avatar, Button } from "@components";
import {
  AdminEnrollee,
  UserSearchResult,
  enrollmentService,
  useSearchUsers,
} from "@domain";

// O que o admin escolheu: o payload da inscrição e o resultado da busca
// (nome/foto/lado — o rascunho exibe).
export type AdminEnrollChoice = {
  enrollee: AdminEnrollee;
  user: UserSearchResult;
};

type Props = {
  // Quem usa decide o que "inscrever" faz: na turma postada chama a API,
  // no rascunho só acrescenta na turma local. Fechar depois do sucesso
  // também é com quem usa.
  onSubmit: (choice: AdminEnrollChoice) => void;
  onClose: () => void;
  isPending?: boolean;
  error?: string | null;
};

// Espera o admin parar de digitar antes de buscar, pra não disparar uma
// busca por tecla.
const SEARCH_DEBOUNCE_MS = 300;

// Admin inscrevendo um aluno cadastrado (busca por nome, e-mail completo ou
// celular completo): ele entra no lado do perfil. Quem não tem conta não é
// inscrito — precisa se cadastrar antes.
export function AdminEnrollForm({
  onSubmit,
  onClose,
  isPending = false,
  error = null,
}: Props) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserSearchResult | null>(
    null,
  );

  const {
    data: results = [],
    isFetching: searching,
    isError: searchFailed,
    error: searchError,
  } = useSearchUsers(search);

  useEffect(() => {
    const timeout = setTimeout(
      () => setSearch(searchInput),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timeout);
  }, [searchInput]);

  const canEnroll = selectedUser?.preferredSide != null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedUser || !canEnroll) return;
    onSubmit({ enrollee: { userId: selectedUser.id }, user: selectedUser });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-md bg-background p-3"
    >
      {selectedUser ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-card px-3 py-2">
          <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
            <Avatar
              name={selectedUser.name}
              photoUrl={selectedUser.photoUrl}
              className="h-6 w-6 text-xs"
            />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{selectedUser.name}</span>
              {selectedUser.preferredSide ? (
                <span className="text-xs text-muted">
                  Lado{" "}
                  {enrollmentService
                    .sideLabel(selectedUser.preferredSide)
                    .toLowerCase()}
                </span>
              ) : (
                <span className="text-xs text-negative">
                  Ainda não escolheu o lado no perfil — peça pra escolher
                  antes de inscrever.
                </span>
              )}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSelectedUser(null)}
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
            placeholder="Buscar por nome, e-mail ou celular completo"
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
              <p className="text-xs text-muted">
                Ninguém encontrado. Quem ainda não tem conta precisa se
                cadastrar antes de ser inscrito.
              </p>
            )}
          {results.length > 0 && (
            <ul className="flex max-h-48 flex-col divide-y divide-rule overflow-y-auto rounded-md border border-line bg-card">
              {results.map(user => (
                <li key={user.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedUser(user)}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-background"
                  >
                    <Avatar
                      name={user.name}
                      photoUrl={user.photoUrl}
                      className="h-6 w-6 text-xs"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-ink">{user.name}</span>
                      {user.phone && (
                        <span className="text-xs text-muted">{user.phone}</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && <p className="text-sm text-negative">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" disabled={!canEnroll || isPending}>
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
