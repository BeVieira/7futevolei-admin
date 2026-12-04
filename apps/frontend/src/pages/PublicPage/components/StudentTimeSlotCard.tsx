import { CSSProperties, FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CourtLineups } from "./CourtLineups";
import { PushNotificationsInvite } from "./PushNotificationsInvite";
import { SignupInviteModal } from "./SignupInviteModal";
import { WaitlistModal } from "./WaitlistModal";
import { Button, ClassSessionCard } from "@components";
import { PeopleIcon } from "@assets";
import {
  GuestEnrollmentSummary,
  Me,
  MyEnrollmentSummary,
  Side,
  TimeSlotSummary,
  authService,
  aulaService,
  enrollmentService,
  useCancelGuestEnrollment,
  useCancelMyEnrollment,
  useEnrollGuest,
  useEnrollStudent,
  useGetTimeSlotById,
} from "@domain";

type Props = {
  timeSlot: TimeSlotSummary;
  // `null` = ninguém logado.
  me: Me | null;
  // Inscrição do usuário logado neste horário (vem de "minhas aulas"), ou
  // `null` se não está inscrito.
  myEnrollment: MyEnrollmentSummary | null;
  // Inscrição sem conta feita deste aparelho neste horário, ou `null`.
  guestEnrollment: GuestEnrollmentSummary | null;
  // Abre o card já expandido e rola até ele — quem voltou do login pra
  // este horário (`?horario=<id>`).
  focused?: boolean;
};

// Um horário da tela pública. A inscrição é no horário: a fila (por lado)
// soma as vagas de todas as quadras, e a quadra em que cada um joga o
// professor define depois, pelo nível.
export function StudentTimeSlotCard({
  timeSlot,
  me,
  myEnrollment,
  guestEnrollment,
  focused = false,
}: Props) {
  const navigate = useNavigate();
  const cardRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(!focused);
  const [showForm, setShowForm] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [signupInviteOpen, setSignupInviteOpen] = useState(false);
  const [acceptsLockCommitment, setAcceptsLockCommitment] = useState(false);
  // Convite de notificações: só no card da inscrição que acabou de dar certo.
  const [showPushInvite, setShowPushInvite] = useState(false);
  // Inscrição sem conta: nome e lado digitados, pré-preenchidos com os da
  // última vez neste aparelho.
  const [guestName, setGuestName] = useState(
    () => enrollmentService.readGuestProfile().guestName ?? "",
  );
  const [guestSide, setGuestSide] = useState<Side | "">(
    () => enrollmentService.readGuestProfile().side ?? "",
  );

  useEffect(() => {
    if (focused) {
      setCollapsed(false);
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [focused]);

  const turmaLabels = aulaService.turmaLabelsOf(timeSlot.courts);
  const expandedLineups = !collapsed;
  // O usuário sempre entra no lado do perfil — é a lotação desse lado nas
  // turmas do nível dele que decide se a inscrição vira lista de espera.
  const mySide = me?.preferredSide ?? null;
  const mySideFull =
    mySide !== null &&
    aulaService.isSideFullForLevel(timeSlot, mySide, me?.level ?? null);
  // Logado com nível: só entra em horário com turma do nível dele (o backend
  // confere de novo). Convidado: o backend decide.
  const levelBlocked =
    me !== null && !aulaService.hasCourtForLevel(me.level, timeSlot.courts);

  const enrollMutation = useEnrollStudent(timeSlot.id);
  const cancelMutation = useCancelMyEnrollment(timeSlot.id);
  const enrollGuestMutation = useEnrollGuest(timeSlot.id);
  const cancelGuestMutation = useCancelGuestEnrollment(timeSlot.id);

  const { data: detail, isLoading: waitlistLoading } = useGetTimeSlotById(
    timeSlot.id,
    { enabled: waitlistOpen },
  );

  // Onde o login devolve a pessoa: esta data, com este horário aberto.
  const returnPath = `/?data=${timeSlot.date.slice(0, 10)}&horario=${timeSlot.id}`;

  function closeForm() {
    setShowForm(false);
    setAcceptsLockCommitment(false);
  }

  function openForm() {
    setCollapsed(false);
    setShowForm(true);
  }

  function enroll() {
    enrollMutation.mutate(undefined, {
      onSuccess: () => {
        setShowPushInvite(true);
        closeForm();
      },
    });
  }

  // Logado sem lado no perfil, vai escolher o lado e volta. Logado com tudo
  // certo, a inscrição é direta — o formulário só aparece com a lista
  // trancada, pra aceitar o compromisso. Sem login, primeiro o convite pra
  // criar a conta (a não ser que já tenha dito "agora não" nesta visita) e,
  // como convidado, o formulário de nome e lado.
  function participate() {
    if (me && !me.preferredSide) {
      navigate("/perfil", { state: { from: returnPath } });
      return;
    }
    if (!me) {
      if (authService.isSignupInviteDismissed()) {
        openForm();
      } else {
        setSignupInviteOpen(true);
      }
      return;
    }
    if (timeSlot.isLocked) {
      openForm();
      return;
    }
    enroll();
  }

  function login() {
    navigate("/login", { state: { from: returnPath } });
  }

  function continueAsGuest() {
    authService.dismissSignupInvite();
    setSignupInviteOpen(false);
    openForm();
  }

  function handleSubmitForm(e: FormEvent) {
    e.preventDefault();
    if (timeSlot.isLocked && !acceptsLockCommitment) return;
    if (me) {
      enroll();
      return;
    }
    const name = guestName.trim();
    if (!name || !guestSide) return;
    enrollGuestMutation.mutate(
      { guestName: name, side: guestSide },
      { onSuccess: closeForm },
    );
  }

  function handleCancel() {
    cancelMutation.mutate(undefined, {
      onSuccess: () => setShowPushInvite(false),
    });
  }

  function handleJoinWaitlist() {
    setWaitlistOpen(false);
    participate();
  }

  const submitting =
    enrollMutation.isPending ||
    cancelMutation.isPending ||
    enrollGuestMutation.isPending ||
    cancelGuestMutation.isPending;
  const actionError =
    enrollMutation.error ??
    cancelMutation.error ??
    enrollGuestMutation.error ??
    cancelGuestMutation.error;
  // Inscrição que este aparelho conhece: a da conta logada ou, sem ela, a
  // feita sem conta.
  const enrolled = myEnrollment
    ? {
        name: me?.name ?? "",
        status: myEnrollment.enrollment.status,
        classLevel: myEnrollment.enrollment.classLevel,
        court: myEnrollment.court,
        cancel: handleCancel,
      }
    : guestEnrollment
      ? {
          name: guestEnrollment.enrollment.studentName,
          status: guestEnrollment.enrollment.status,
          classLevel: guestEnrollment.enrollment.classLevel,
          court: null,
          cancel: () => cancelGuestMutation.mutate(guestEnrollment.cancelToken),
        }
      : null;

  return (
    <div
      ref={cardRef}
      // Largura de uma coluna da lista (2 a partir de `sm`, 3 a partir de
      // `xl`, descontando o `gap-4`). Aberto, o card tem a largura das
      // turmas lado a lado (18rem cada + 1rem entre elas
      // + o padding e a borda do card) — no mínimo uma coluna, no máximo a
      // linha inteira (aí as quadras quebram linha). Calculado pelas
      // quadras, e não pelo conteúdo, pra um texto longo (aviso de lista
      // trancada, formulário) não esticar o card.
      className={`w-full scroll-mt-4 ${
        expandedLineups
          ? "sm:w-[var(--lineups-width)] sm:min-w-[calc((100%-1rem)/2)] sm:max-w-full xl:min-w-[calc((100%-2rem)/3)]"
          : "sm:w-[calc((100%-1rem)/2)] xl:w-[calc((100%-2rem)/3)]"
      }`}
      style={
        expandedLineups
          ? ({
              "--lineups-width": `calc(${timeSlot.lineups.length} * 18rem + ${timeSlot.lineups.length - 1} * 1rem + 2rem + 2px)`,
            } as CSSProperties)
          : undefined
      }
    >
      {waitlistOpen && (
        <WaitlistModal
          waitlist={detail?.waitlist ?? []}
          loading={waitlistLoading}
          onClose={() => setWaitlistOpen(false)}
          onJoinWaitlist={
            enrolled || levelBlocked ? undefined : handleJoinWaitlist
          }
        />
      )}

      {signupInviteOpen && (
        <SignupInviteModal
          timeSlot={timeSlot}
          onLogin={login}
          onContinueAsGuest={continueAsGuest}
          onClose={() => setSignupInviteOpen(false)}
        />
      )}

      <ClassSessionCard
        title={`${timeSlot.startTime} - ${timeSlot.endTime}`}
        occupancy={{
          filled: timeSlot.confirmedCount,
          total: timeSlot.capacity,
        }}
        collapsed={collapsed}
        onToggle={() => setCollapsed(v => !v)}
        headerRight={
          <>
            {timeSlot.waitlistCount > 0 && (
              <button
                type="button"
                onClick={() => setWaitlistOpen(true)}
                className="num whitespace-nowrap rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-xs font-medium text-warning-ink"
              >
                {timeSlot.waitlistCount} na espera
              </button>
            )}
            <span
              className="num flex items-center gap-1.5 text-sm text-muted"
              aria-label={`${timeSlot.confirmedCount} de ${timeSlot.capacity} vagas preenchidas`}
            >
              <PeopleIcon className="h-4 w-4" />
              <span>
                <span className="font-semibold text-ink">
                  {timeSlot.confirmedCount}
                </span>
                /{timeSlot.capacity}
              </span>
            </span>
          </>
        }
      >
        <CourtLineups
          timeSlot={timeSlot}
          myCourtId={myEnrollment?.court?.id ?? null}
        />

        {timeSlot.awaiting.length > 0 && (
          <p className="text-xs text-muted">
            Aguardando o professor definir o nível:{" "}
            <span className="text-ink">{timeSlot.awaiting.join(", ")}</span>
          </p>
        )}

        {actionError && (
          <p className="text-sm text-negative">{actionError.message}</p>
        )}

        {enrolled ? (
          <div className="flex flex-col gap-2">
            <div
              className={`flex flex-col gap-0.5 rounded-md px-3 py-2 text-sm ${
                enrolled.status === "CONFIRMED"
                  ? "bg-accent-soft text-accent-ink"
                  : "border border-warning-border bg-warning-bg text-warning-ink"
              }`}
            >
              <p className="font-medium">
                {enrolled.status === "WAITLISTED"
                  ? `${enrolled.name}, você está na lista de espera${enrolled.classLevel ? ` da turma ${enrolled.classLevel}` : ""}`
                  : `${enrolled.name}, você está inscrito`}
              </p>
              <p className="text-xs">
                {enrolled.status === "CONFIRMED"
                  ? `Sua turma: ${(enrolled.court && turmaLabels.get(enrolled.court.id)) ?? enrolled.classLevel}`
                  : enrolled.status === "AWAITING_LEVEL"
                    ? "Aguardando o professor definir seu nível — aí você entra na turma do seu nível (ou na espera dela)."
                    : "Se abrir vaga na sua turma, você entra automaticamente."}
              </p>
            </div>
            {showPushInvite && <PushNotificationsInvite />}
            {timeSlot.isLocked ? (
              <p className="text-xs text-muted">
                Lista trancada — não é mais possível cancelar. Fale com o
                professor em caso de imprevisto.
              </p>
            ) : (
              <Button
                variant="danger"
                onClick={enrolled.cancel}
                disabled={submitting}
              >
                Cancelar minha vaga
              </Button>
            )}
          </div>
        ) : levelBlocked ? (
          <p className="rounded-md bg-raised px-3 py-2 text-sm text-muted">
            Este horário não tem turma do seu nível ({me?.level}).
          </p>
        ) : showForm && (!me || mySide) ? (
          <form onSubmit={handleSubmitForm} className="flex flex-col gap-3">
            {me && mySide ? (
              <p className="text-sm text-muted">
                Inscrevendo{" "}
                <span className="font-medium text-ink">{me.name}</span> no lado{" "}
                {enrollmentService.sideLabel(mySide).toLowerCase()}
                {mySideFull ? " (lista de espera)" : ""}
              </p>
            ) : (
              <>
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder="Seu nome"
                  aria-label="Seu nome"
                  value={guestName}
                  onChange={e => setGuestName(e.target.value)}
                  className="field"
                />
                <div className="grid grid-cols-2 gap-2">
                  {(["LEFT", "RIGHT"] as const).map(side => (
                    <label key={side} className="option">
                      <input
                        type="radio"
                        required
                        name={`guest-side-${timeSlot.id}`}
                        value={side}
                        checked={guestSide === side}
                        onChange={() => setGuestSide(side)}
                      />
                      {enrollmentService.sideLabel(side)}
                    </label>
                  ))}
                </div>
              </>
            )}
            {timeSlot.isLocked && (
              <div className="rounded-md border border-warning-border bg-warning-bg p-3 text-sm text-warning-ink">
                <p className="mb-2.5 font-medium">
                  A lista dessa aula já está trancada. Ao se inscrever agora
                  você não poderá mais cancelar e se compromete a participar,
                  mediante pagamento, mesmo em caso de ausência.
                </p>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    required
                    checked={acceptsLockCommitment}
                    onChange={e => setAcceptsLockCommitment(e.target.checked)}
                  />
                  Estou ciente e concordo
                </label>
              </div>
            )}
            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={
                  submitting ||
                  (timeSlot.isLocked && !acceptsLockCommitment) ||
                  (!me && (!guestName.trim() || !guestSide))
                }
              >
                Confirmar
              </Button>
              <Button type="button" variant="secondary" onClick={closeForm}>
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Button onClick={participate} disabled={submitting}>
              {me && !mySide
                ? "Escolher meu lado para participar"
                : mySideFull
                  ? "Entrar na lista de espera"
                  : "Quero participar"}
            </Button>
            {mySide && (
              <p className="text-xs text-muted">
                {me?.level
                  ? `Você entra na turma ${me.level}, no lado ${enrollmentService.sideLabel(mySide).toLowerCase()} — dá pra trocar o lado no perfil.`
                  : `Você ainda não tem nível: a inscrição fica aguardando o professor definir. Lado ${enrollmentService.sideLabel(mySide).toLowerCase()} (dá pra trocar no perfil).`}
              </p>
            )}
          </div>
        )}
      </ClassSessionCard>
    </div>
  );
}
