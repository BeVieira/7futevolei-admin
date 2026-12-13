import { ChangeEvent, FormEvent, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Avatar,
  Button,
  Card,
  PasswordInput,
  PushNotificationsControl,
} from "@components";
import {
  Me,
  Side,
  enrollmentService,
  authService,
  useChangePassword,
  useDeleteAccount,
  useGetMe,
  useLogout,
  useRemoveMyPhoto,
  useSetMyPhoto,
  useUpdateMyName,
  useUpdateMyPreferredSide,
  userService,
} from "@domain";

const SIDES: Side[] = ["LEFT", "RIGHT"];

// Quem chega aqui sem lado preferido (vindo do login ou de "Quero
// participar") traz o destino original em `from`.
type LocationState = { from?: string } | null;

// Rota protegida por `RequireAuth`: aqui sempre há usuário logado.
export function PerfilPage() {
  const { data: me } = useGetMe();
  if (!me) return null;
  return <Perfil me={me} />;
}

function Perfil({ me }: { me: Me }) {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LocationState)?.from;
  const [name, setName] = useState(me.name);
  const [saved, setSaved] = useState(false);
  const updateNameMutation = useUpdateMyName();
  const updateSideMutation = useUpdateMyPreferredSide();
  const setPhotoMutation = useSetMyPhoto();
  const removePhotoMutation = useRemoveMyPhoto();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoBusy = setPhotoMutation.isPending || removePhotoMutation.isPending;
  const logoutMutation = useLogout();
  const deleteAccountMutation = useDeleteAccount();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const changePasswordMutation = useChangePassword();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newConfirmation, setNewConfirmation] = useState("");
  const [passwordChanged, setPasswordChanged] = useState(false);

  const nameChanged = name.trim() !== me.name;

  function handlePhotoChosen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Zera o campo: escolher o mesmo arquivo de novo também dispara.
    e.target.value = "";
    if (file) setPhotoMutation.mutate(file);
  }

  function handleSaveName(e: FormEvent) {
    e.preventDefault();
    if (!userService.isValidName(name) || !nameChanged) return;
    setSaved(false);
    updateNameMutation.mutate(name, {
      onSuccess: updated => {
        setName(updated.name);
        setSaved(true);
      },
    });
  }

  const canChangePassword =
    currentPassword.length > 0 &&
    authService.isValidPassword(newPassword) &&
    newPassword === newConfirmation &&
    !changePasswordMutation.isPending;

  function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!canChangePassword) return;
    setPasswordChanged(false);
    changePasswordMutation.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          setCurrentPassword("");
          setNewPassword("");
          setNewConfirmation("");
          setPasswordChanged(true);
          // Senha provisória trocada: segue pro destino original.
          if (from) navigate(from, { replace: true });
        },
      },
    );
  }

  function handleDeleteAccount(e: FormEvent) {
    e.preventDefault();
    if (me.hasPassword && !deletePassword) return;
    deleteAccountMutation.mutate(me.hasPassword ? deletePassword : undefined, {
      onSuccess: () => navigate("/", { replace: true }),
    });
  }

  function handleLogout() {
    logoutMutation.mutate(undefined, {
      onSuccess: () => navigate("/", { replace: true }),
    });
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <div className="flex items-center gap-4 pb-2">
        <Avatar
          name={me.name}
          photoUrl={me.photoUrl}
          className="h-16 w-16 text-2xl"
        />
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-2xl font-bold tracking-tight text-ink">
            {me.name}
          </h1>
          {me.email && (
            <p className="truncate text-sm text-muted">{me.email}</p>
          )}
          {me.phone && <p className="truncate text-sm text-muted">{me.phone}</p>}
          <div className="mt-1 flex gap-3">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChosen}
              className="hidden"
            />
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => photoInputRef.current?.click()}
              className="text-action text-ink"
            >
              {setPhotoMutation.isPending ? "Enviando..." : "Trocar foto"}
            </button>
            {me.photoUrl && (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => removePhotoMutation.mutate()}
                className="text-action text-muted"
              >
                Remover foto
              </button>
            )}
          </div>
          {(setPhotoMutation.isError || removePhotoMutation.isError) && (
            <p className="text-sm text-negative">
              {(setPhotoMutation.error ?? removePhotoMutation.error)?.message}
            </p>
          )}
        </div>
      </div>

      {me.mustChangePassword && (
        <p className="rounded-md bg-negative-bg p-3 text-sm text-negative">
          Você entrou com uma senha provisória. Crie uma senha nova para
          continuar usando o app.
        </p>
      )}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-ink">
            Seu lado na quadra
          </h2>
          <p className="text-sm text-muted">
            {me.preferredSide
              ? "Você é inscrito sempre neste lado. Se marcou errado, é só trocar."
              : "Escolha uma vez: todas as suas inscrições vão ser neste lado."}
          </p>
        </div>
        {/* Os dois lados como as duas metades da quadra. */}
        <div className="grid grid-cols-2 gap-1 rounded-md bg-raised p-1">
          {SIDES.map(side => {
            const selected = me.preferredSide === side;
            return (
              <button
                key={side}
                type="button"
                aria-pressed={selected}
                disabled={updateSideMutation.isPending}
                onClick={() => {
                  if (me.preferredSide !== side)
                    updateSideMutation.mutate(side);
                }}
                className={`min-h-[40px] rounded px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${
                  selected
                    ? "bg-accent text-white"
                    : "text-muted hover:bg-card hover:text-ink"
                }`}
              >
                {enrollmentService.sideLabel(side)}
              </button>
            );
          })}
        </div>
        {updateSideMutation.isError && (
          <p className="text-sm text-negative">
            {updateSideMutation.error.message}
          </p>
        )}
        {from && me.preferredSide && (
          <Button
            type="button"
            onClick={() => navigate(from, { replace: true })}
          >
            Continuar
          </Button>
        )}
      </Card>

      <Card className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-ink">Seu nível</h2>
        {me.level ? (
          <p className="text-sm text-muted">
            <span className="font-medium text-ink">{me.level.name}</span> — dado pelo
            professor. É por ele que você entra nas turmas do seu nível.
          </p>
        ) : (
          <p className="text-sm text-muted">
            Ainda não classificado. O professor define o seu nível depois de te
            ver jogar.
          </p>
        )}
      </Card>

      <Card>
        <form onSubmit={handleSaveName} className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="profile-name"
              className="text-base font-semibold text-ink"
            >
              Nome exibido nas listas
            </label>
            <input
              id="profile-name"
              required
              maxLength={userService.MAX_NAME_LENGTH}
              value={name}
              onChange={e => {
                setName(e.target.value);
                setSaved(false);
              }}
              className="field text-base"
            />
          </div>
          {updateNameMutation.isError && (
            <p className="text-sm text-negative">
              {updateNameMutation.error.message}
            </p>
          )}
          {saved && !nameChanged && (
            <p className="text-sm text-positive">Nome atualizado.</p>
          )}
          <Button
            type="submit"
            disabled={
              !nameChanged ||
              !userService.isValidName(name) ||
              updateNameMutation.isPending
            }
            className="sm:self-end"
          >
            {updateNameMutation.isPending ? "Salvando..." : "Salvar nome"}
          </Button>
        </form>
      </Card>

      {me.hasPassword && (
        <Card>
          <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
            <h2 className="text-base font-semibold text-ink">Trocar senha</h2>
            <PasswordInput
              aria-label="Senha atual"
              placeholder="Senha atual"
              autoComplete="current-password"
              maxLength={authService.MAX_PASSWORD_LENGTH}
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              className="field text-base"
            />
            <PasswordInput
              aria-label="Nova senha"
              placeholder={`Nova senha (mínimo ${authService.MIN_PASSWORD_LENGTH} caracteres)`}
              autoComplete="new-password"
              maxLength={authService.MAX_PASSWORD_LENGTH}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              className="field text-base"
            />
            <PasswordInput
              aria-label="Repita a nova senha"
              placeholder="Repita a nova senha"
              autoComplete="new-password"
              maxLength={authService.MAX_PASSWORD_LENGTH}
              value={newConfirmation}
              onChange={e => setNewConfirmation(e.target.value)}
              className="field text-base"
            />
            {newConfirmation && newPassword !== newConfirmation && (
              <p className="text-sm text-negative">
                As senhas não são iguais.
              </p>
            )}
            {changePasswordMutation.isError && (
              <p className="text-sm text-negative">
                {changePasswordMutation.error.message}
              </p>
            )}
            {passwordChanged && (
              <p className="text-sm text-positive">
                Senha trocada. Os outros aparelhos foram desconectados.
              </p>
            )}
            <Button
              type="submit"
              disabled={!canChangePassword}
              className="sm:self-end"
            >
              {changePasswordMutation.isPending ? "Salvando..." : "Trocar senha"}
            </Button>
          </form>
        </Card>
      )}

      <Card className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-ink">Notificações</h2>
        <PushNotificationsControl />
      </Card>

      {logoutMutation.isError && (
        <p className="text-sm text-negative">{logoutMutation.error.message}</p>
      )}
      <Button
        type="button"
        variant="outline"
        onClick={handleLogout}
        disabled={logoutMutation.isPending}
      >
        {logoutMutation.isPending ? "Saindo..." : "Sair"}
      </Button>

      {me.role !== "ADMIN" && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-base font-semibold text-ink">Excluir minha conta</h2>
          {confirmingDelete ? (
            <form onSubmit={handleDeleteAccount} className="flex flex-col gap-3">
              <p className="text-sm text-muted">
                Isso apaga seus dados pessoais (nome, celular ou e-mail, senha,
                foto e comprovantes), cancela suas inscrições em aulas
                futuras e não dá para desfazer. Aulas passadas ficam na lista
                como &quot;Conta removida&quot;.
              </p>
              {me.hasPassword && (
                <PasswordInput
                  aria-label="Sua senha"
                  placeholder="Digite sua senha para confirmar"
                  autoComplete="current-password"
                  maxLength={authService.MAX_PASSWORD_LENGTH}
                  value={deletePassword}
                  onChange={e => setDeletePassword(e.target.value)}
                  className="field text-base"
                />
              )}
              {deleteAccountMutation.isError && (
                <p className="text-sm text-negative">
                  {deleteAccountMutation.error.message}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  type="submit"
                  variant="danger"
                  disabled={
                    deleteAccountMutation.isPending ||
                    (me.hasPassword && !deletePassword)
                  }
                >
                  {deleteAccountMutation.isPending
                    ? "Excluindo..."
                    : "Excluir definitivamente"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setConfirmingDelete(false);
                    setDeletePassword("");
                  }}
                  disabled={deleteAccountMutation.isPending}
                >
                  Voltar
                </Button>
              </div>
            </form>
          ) : (
            <>
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmingDelete(true)}
                className="sm:self-start"
              >
                Excluir minha conta
              </Button>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
