import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { Button, Card } from "@components";
import {
  authService,
  useGetMe,
  useLoadGoogleSignIn,
  useLoginWithPhone,
} from "@domain";

type LocationState = { from?: string } | null;

// Entrar com Google pelo fluxo de redirect: o botão leva a página pro
// Google, que posta o resultado no backend (/api/auth/google/callback); o
// backend grava os cookies e manda de volta pra cá com `?status=ok` ou
// `?erro=<código>`. O caminho pra onde voltar depois fica guardado antes de
// sair (ver `authService.rememberLoginReturnPath`).
export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const buttonRef = useRef<HTMLDivElement>(null);

  const returningFromGoogle = searchParams.get("status") === "ok";
  const errorCode = searchParams.get("erro");
  const from = (location.state as LocationState)?.from;

  const { data: me, isLoading: isLoadingMe } = useGetMe();
  const { data: nonce, error: googleError } = useLoadGoogleSignIn();
  const loginMutation = useLoginWithPhone();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  // Na ida (sem resultado do Google na URL), guarda pra onde voltar. Na
  // volta, não sobrescreve — é justamente o que vai ser usado agora.
  useEffect(() => {
    if (!returningFromGoogle && !errorCode) {
      authService.rememberLoginReturnPath(from ?? "/");
    }
  }, [returningFromGoogle, errorCode, from]);

  // `takeLoginReturnPath` lê e apaga — o ref impede uma segunda leitura
  // (StrictMode roda o efeito duas vezes em dev) de achar o storage vazio e
  // mandar pra "/" por cima do destino certo. Quem ainda não escolheu o
  // lado preferido passa antes pelo /perfil, que oferece seguir pro destino
  // depois (`from`).
  const redirectedRef = useRef(false);
  useEffect(() => {
    if (me && !redirectedRef.current) {
      redirectedRef.current = true;
      const returnPath = authService.takeLoginReturnPath();
      if (me.mustChangePassword) {
        navigate("/perfil", { replace: true, state: { from: returnPath } });
      } else if (me.preferredSide) {
        navigate(returnPath, { replace: true });
      } else {
        navigate("/perfil", { replace: true, state: { from: returnPath } });
      }
    }
  }, [me, navigate]);

  useEffect(() => {
    if (nonce && !me && buttonRef.current) {
      authService.renderGoogleSignInButton(buttonRef.current, nonce);
    }
  }, [nonce, me, isLoadingMe]);

  // O Google voltou com sucesso, mas não há sessão: o navegador recusou os
  // cookies (ex: bloqueio de cookies ligado).
  const sessionNotKept = returningFromGoogle && !isLoadingMe && !me;

  const errorMessage = errorCode
    ? authService.loginErrorMessage(errorCode)
    : sessionNotKept
      ? "O login funcionou, mas o navegador não guardou a sessão. Verifique se os cookies estão liberados e tente de novo."
      : (googleError?.message ?? null);

  function handlePhoneLogin(e: FormEvent) {
    e.preventDefault();
    if (!authService.isValidPhone(phone) || !password) return;
    loginMutation.mutate({ phone, password });
  }

  if (isLoadingMe || me) {
    return <p className="text-sm text-muted">Carregando...</p>;
  }

  return (
    <div className="flex justify-center pt-4 sm:pt-12">
      <Card className="flex w-full max-w-sm flex-col items-center gap-4 p-6">
        <img
          src="/pwa-192x192.png"
          alt=""
          className="h-14 w-14 rounded-full"
        />
        <h1 className="text-2xl font-bold tracking-tight text-ink">Entrar</h1>
        <p className="text-center text-sm text-muted">
          Entre para se inscrever nas aulas, ver suas inscrições e enviar
          comprovantes.
        </p>
        <div
          ref={buttonRef}
          className="flex min-h-[44px] w-full justify-center"
        />
        {errorMessage && (
          <p className="text-center text-sm text-negative">{errorMessage}</p>
        )}

        <div className="flex w-full items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-line" />
          ou com celular
          <span className="h-px flex-1 bg-line" />
        </div>

        <form onSubmit={handlePhoneLogin} className="flex w-full flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="login-phone" className="text-sm font-medium text-ink">
              Celular
            </label>
            <input
              id="login-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(11) 91234-5678"
              value={phone}
              onChange={e => setPhone(authService.formatPhoneInput(e.target.value))}
              className="field text-base"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="login-password"
              className="text-sm font-medium text-ink"
            >
              Senha
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              maxLength={authService.MAX_PASSWORD_LENGTH}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="field text-base"
            />
          </div>
          {loginMutation.isError && (
            <p className="text-sm text-negative">
              {loginMutation.error.message}
            </p>
          )}
          <Button
            type="submit"
            disabled={
              !authService.isValidPhone(phone) ||
              !password ||
              loginMutation.isPending
            }
          >
            {loginMutation.isPending ? "Entrando..." : "Entrar"}
          </Button>
          <p className="text-center text-xs text-muted">
            Esqueceu a senha? Fale com a organização.
          </p>
        </form>

        <p className="text-center text-sm text-muted">
          Ainda não tem conta?{" "}
          <Link to="/cadastro" className="text-action text-accent">
            Criar conta com celular
          </Link>
        </p>
        <Link to="/privacidade" className="text-action text-xs text-muted">
          Política de Privacidade
        </Link>
      </Card>
    </div>
  );
}
