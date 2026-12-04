import { Button, Modal } from "@components";
import { TimeSlotSummary } from "@domain";
import { formatDateLabel } from "@utils";

type Props = {
  timeSlot: TimeSlotSummary;
  // Vai pro login com o Google e volta pra este horário na tela pública.
  onLogin: () => void;
  // "Agora não": segue pro formulário de convidado (nome + lado).
  onContinueAsGuest: () => void;
  onClose: () => void;
};

// O que a conta dá a mais que a inscrição como convidado.
const ACCOUNT_BENEFITS = [
  "Inscrição em 1 toque, sem digitar nome e lado toda vez",
  "Aviso no celular na hora em que você sai da lista de espera",
  "Comprovante enviado pelo app, com lembrete",
  "Todas as suas aulas num lugar só",
];

// Mostrado a quem não está logado ao tocar em "Quero participar", **antes**
// da inscrição: convida a criar a conta com o Google (e voltar pra este
// horário já logado) ou seguir como convidado. "Agora não" vale até fechar o
// navegador (ver `authService.dismissSignupInvite`).
export function SignupInviteModal({
  timeSlot,
  onLogin,
  onContinueAsGuest,
  onClose,
}: Props) {
  return (
    <Modal title="Que tal criar sua conta?" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink">
          Você está se inscrevendo na aula de{" "}
          <span className="font-medium">
            {formatDateLabel(timeSlot.date)} às {timeSlot.startTime}
          </span>
          . Com uma conta, fica tudo mais fácil:
        </p>

        <ul className="flex flex-col gap-1.5 rounded-md bg-accent-soft p-4 text-sm text-ink">
          {ACCOUNT_BENEFITS.map(benefit => (
            <li key={benefit} className="flex gap-2.5">
              <span
                className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent-mark"
                aria-hidden="true"
              />
              {benefit}
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-1.5">
          <Button type="button" onClick={onLogin} className="sm:w-full">
            Criar minha conta com o Google
          </Button>
          <p className="text-center text-xs text-muted">
            Leva 10 segundos — você volta direto pra este horário.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={onContinueAsGuest}
          className="sm:w-full"
        >
          Agora não, me inscrever como convidado
        </Button>
      </div>
    </Modal>
  );
}
