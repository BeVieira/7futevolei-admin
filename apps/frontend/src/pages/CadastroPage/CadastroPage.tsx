import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card } from "@components";
import {
  Side,
  authService,
  enrollmentService,
  useGetMe,
  useRegister,
  userService,
} from "@domain";

const SIDES: Side[] = ["LEFT", "RIGHT"];

// Cadastro por celular + senha: alternativa ao Google, só pra aluno. O
// celular é o identificador da conta. O backend já abre a sessão, então
// depois de criar a conta a pessoa segue pro caminho que tentava acessar.
export function CadastroPage() {
  const navigate = useNavigate();
  const { data: me } = useGetMe();
  const registerMutation = useRegister();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [side, setSide] = useState<Side | "">("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [accepted, setAccepted] = useState(false);

  // Já logado (ou recém-cadastrado): sai daqui. `takeLoginReturnPath` lê e
  // apaga, então o ref evita uma segunda leitura (StrictMode).
  const redirectedRef = useRef(false);
  useEffect(() => {
    if (me && !redirectedRef.current) {
      redirectedRef.current = true;
      navigate(authService.takeLoginReturnPath(), { replace: true });
    }
  }, [me, navigate]);

  const passwordsMatch = password === confirmation;
  const canSubmit =
    userService.isValidName(name) &&
    authService.isValidPhone(phone) &&
    side !== "" &&
    authService.isValidPassword(password) &&
    passwordsMatch &&
    accepted &&
    !registerMutation.isPending;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || !side) return;
    registerMutation.mutate({ name, phone, preferredSide: side, password });
  }

  return (
    <div className="flex justify-center pt-4 sm:pt-8">
      <Card className="flex w-full max-w-sm flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Criar conta
          </h1>
          <p className="text-sm text-muted">
            Use seu celular para entrar, sem precisar de conta Google.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="cad-name" className="text-sm font-medium text-ink">
              Nome exibido nas listas
            </label>
            <input
              id="cad-name"
              required
              autoComplete="name"
              maxLength={userService.MAX_NAME_LENGTH}
              value={name}
              onChange={e => setName(e.target.value)}
              className="field text-base"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="cad-phone" className="text-sm font-medium text-ink">
              Celular (com DDD)
            </label>
            <input
              id="cad-phone"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(11) 91234-5678"
              value={phone}
              onChange={e => setPhone(authService.formatPhoneInput(e.target.value))}
              className="field text-base"
            />
            <p className="text-xs text-muted">
              É o número que você vai usar para entrar.
            </p>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium text-ink">
              Seu lado na quadra
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {SIDES.map(option => (
                <label key={option} className="option">
                  <input
                    type="radio"
                    name="cad-side"
                    checked={side === option}
                    onChange={() => setSide(option)}
                  />
                  {enrollmentService.sideLabel(option)}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1">
            <label htmlFor="cad-pass" className="text-sm font-medium text-ink">
              Senha
            </label>
            <input
              id="cad-pass"
              required
              type="password"
              autoComplete="new-password"
              minLength={authService.MIN_PASSWORD_LENGTH}
              maxLength={authService.MAX_PASSWORD_LENGTH}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="field text-base"
            />
            <p className="text-xs text-muted">
              Mínimo de {authService.MIN_PASSWORD_LENGTH} caracteres.
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="cad-confirm" className="text-sm font-medium text-ink">
              Repita a senha
            </label>
            <input
              id="cad-confirm"
              required
              type="password"
              autoComplete="new-password"
              maxLength={authService.MAX_PASSWORD_LENGTH}
              value={confirmation}
              onChange={e => setConfirmation(e.target.value)}
              className="field text-base"
            />
            {confirmation && !passwordsMatch && (
              <p className="text-xs text-negative">As senhas não são iguais.</p>
            )}
          </div>

          <label className="flex items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={accepted}
              onChange={e => setAccepted(e.target.checked)}
              className="mt-1"
            />
            <span>
              Li e aceito a{" "}
              <a
                href="/privacidade"
                target="_blank"
                rel="noreferrer"
                className="text-action text-accent"
              >
                Política de Privacidade
              </a>
              .
            </span>
          </label>

          {registerMutation.isError && (
            <p className="text-sm text-negative">
              {registerMutation.error.message}
            </p>
          )}

          <Button type="submit" disabled={!canSubmit}>
            {registerMutation.isPending ? "Criando..." : "Criar conta"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted">
          Já tem conta?{" "}
          <Link to="/login" className="text-action text-accent">
            Entrar
          </Link>
        </p>
      </Card>
    </div>
  );
}
