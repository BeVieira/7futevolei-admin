import { useEffect, useState } from "react";
import { AdminTabs, Avatar, Button, Card } from "@components";
import { useResetUserPassword, useSearchUsers } from "@domain";
import type { UserSearchResult } from "@domain";

const SEARCH_DEBOUNCE_MS = 300;

// Alunos que só têm conta por celular não têm "esqueci a senha" por e-mail:
// o aluno avisa a organização e o admin redefine aqui. A senha provisória
// aparece uma única vez; o aluno é obrigado a trocá-la ao entrar.
export function AdminUsersPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timeout = setTimeout(
      () => setSearch(searchInput),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timeout);
  }, [searchInput]);

  const {
    data: results = [],
    isFetching,
    isError,
    error,
  } = useSearchUsers(search);

  return (
    <div className="flex flex-col gap-4">
      <AdminTabs />
      <div className="flex flex-col gap-2">
        <label htmlFor="users-search" className="text-base font-semibold text-ink">
          Buscar aluno
        </label>
        <input
          id="users-search"
          value={searchInput}
          onChange={e => setSearchInput(e.target.value)}
          placeholder="Nome, e-mail completo ou celular completo"
          className="field text-base"
        />
      </div>

      {isError && <p className="text-sm text-negative">{error.message}</p>}
      {isFetching && <p className="text-sm text-muted">Buscando...</p>}
      {!isFetching && search.trim().length >= 2 && results.length === 0 && (
        <p className="text-sm text-muted">Nenhum aluno encontrado.</p>
      )}

      <ul className="flex flex-col gap-2">
        {results.map(user => (
          <UserRow key={user.id} user={user} />
        ))}
      </ul>
    </div>
  );
}

function UserRow({ user }: { user: UserSearchResult }) {
  const resetMutation = useResetUserPassword();
  const [confirming, setConfirming] = useState(false);

  return (
    <li>
      <Card className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Avatar
            name={user.name}
            photoUrl={user.photoUrl}
            className="h-9 w-9 text-sm"
          />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-ink">
              {user.name}
            </span>
            <span className="text-xs text-muted">
              {user.phone ?? "Conta Google"}
            </span>
          </div>
        </div>

        {user.phone && !resetMutation.data && (
          confirming ? (
            <div className="flex flex-col gap-2 rounded-md bg-background p-3">
              <p className="text-sm text-ink">
                Gerar senha provisória para {user.name}? Ele sai de todos os
                aparelhos e precisa trocá-la ao entrar.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="danger"
                  disabled={resetMutation.isPending}
                  onClick={() => resetMutation.mutate(user.id)}
                >
                  {resetMutation.isPending ? "Gerando..." : "Gerar senha"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirming(false)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(true)}
              className="sm:self-start"
            >
              Redefinir senha
            </Button>
          )
        )}

        {resetMutation.isError && (
          <p className="text-sm text-negative">{resetMutation.error.message}</p>
        )}

        {resetMutation.data && (
          <div className="flex flex-col gap-1 rounded-md bg-accent-soft p-3">
            <p className="text-sm text-accent-ink">
              Senha provisória (só aparece agora, envie ao aluno):
            </p>
            <code className="select-all text-lg font-semibold tracking-wide text-ink">
              {resetMutation.data.temporaryPassword}
            </code>
          </div>
        )}
      </Card>
    </li>
  );
}
