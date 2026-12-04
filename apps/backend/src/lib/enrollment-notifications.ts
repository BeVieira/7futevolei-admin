import {
  computeClassSessionEnd,
  hasClassSessionEnded,
} from "./class-session-lock";
import {
  PushDeliveryOptions,
  PushNotConfiguredError,
  PushPayload,
  sendPushNotification,
} from "./push-service";

// Avisos por push ligados a mudanças numa inscrição. Todos são
// best-effort: chamados **depois** da transação commitar e sem `await` pelo
// chamador (`void notifyX(...)`), nunca rejeitam — falha de push (ou push
// não configurado) só vira log, a operação de inscrição já foi concluída.
// Só recebe quem tem `userId`: convidado não tem aparelho inscrito.

// O horário da inscrição — a inscrição é no horário, não numa quadra.
type TimeSlotInfo = {
  date: Date;
  startTime: string;
  endTime: string;
};

// Quem recebe: o usuário dono de uma inscrição. O id da inscrição vira o
// `topic` do push.
export type EnrollmentRecipient = { enrollmentId: number; userId: number };

const REMINDER_TTL_SECONDS = 24 * 60 * 60;
// Piso do TTL: o serviço de push trata TTL 0 como "entrega agora ou
// descarta", o que perderia o aviso de um celular momentaneamente offline.
const MIN_TTL_SECONDS = 60;

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

// "qui, 03/10". `date` é meia-noite UTC do dia no Brasil, então os getters
// UTC já dão o dia certo.
export function describeClassDay(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${WEEKDAYS[date.getUTCDay()]}, ${day}/${month}`;
}

// "de qui, 03/10, às 07:00".
function describeTimeSlot(timeSlot: TimeSlotInfo): string {
  return `de ${describeClassDay(timeSlot.date)}, às ${timeSlot.startTime}`;
}

// Um aviso por inscrição, com `topic` próprio: se o aparelho estiver offline
// e chegarem dois avisos da mesma inscrição, o serviço de push entrega só o
// mais recente. O topic precisa ser base64url *decodificável* (até 32
// caracteres): a Apple recusa com `BadWebPushTopic` um texto cru como
// "enrollment-14", cujo comprimento (13, ≡ 1 mod 4) não é base64 válido.
// Por isso codificamos; com id de até 10 dígitos dá no máximo 28 caracteres.
function enrollmentTopic(enrollmentId: number): string {
  return Buffer.from(`enrollment-${enrollmentId}`).toString("base64url");
}

// Aviso de mudança na inscrição só vale até a aula terminar — depois disso
// não adianta entregar (o TTL faz o serviço de push descartar sozinho).
function untilClassEnds(timeSlot: TimeSlotInfo): PushDeliveryOptions {
  const secondsLeft = Math.floor(
    (computeClassSessionEnd(timeSlot).getTime() - Date.now()) / 1000,
  );
  return { TTL: Math.max(secondsLeft, MIN_TTL_SECONDS), urgency: "high" };
}

async function notifyRecipients(
  recipients: EnrollmentRecipient[],
  payload: PushPayload,
  options: PushDeliveryOptions,
) {
  await Promise.all(
    recipients.map(async ({ enrollmentId, userId }) => {
      try {
        await sendPushNotification(
          payload,
          { userId },
          { ...options, topic: enrollmentTopic(enrollmentId) },
        );
      } catch (error) {
        if (error instanceof PushNotConfiguredError) return;
        console.error("Falha ao enviar notificação de inscrição:", error);
      }
    }),
  );
}

// Aviso sobre aula que já terminou (ex: admin limpando turma antiga) não
// serve pra nada — só confundiria o aluno.
function isStillRelevant(timeSlot: TimeSlotInfo): boolean {
  return !hasClassSessionEnded(timeSlot);
}

export async function notifyWaitlistPromotion(
  timeSlot: TimeSlotInfo,
  recipients: EnrollmentRecipient[],
) {
  if (recipients.length === 0 || !isStillRelevant(timeSlot)) return;

  await notifyRecipients(
    recipients,
    {
      title: "Você saiu da lista de espera!",
      body: `Abriu uma vaga e sua inscrição na aula ${describeTimeSlot(timeSlot)} está confirmada.`,
      url: "/minhas-aulas",
    },
    untilClassEnds(timeSlot),
  );
}

export async function notifyWaitlistDemotion(
  timeSlot: TimeSlotInfo,
  recipients: EnrollmentRecipient[],
) {
  if (recipients.length === 0 || !isStillRelevant(timeSlot)) return;

  await notifyRecipients(
    recipients,
    {
      title: "Você voltou para a lista de espera",
      body: `A aula ${describeTimeSlot(timeSlot)} teve as vagas reduzidas e sua inscrição voltou para a lista de espera.`,
      url: "/minhas-aulas",
    },
    untilClassEnds(timeSlot),
  );
}

export async function notifyEnrollmentRemoved(
  timeSlot: TimeSlotInfo,
  recipient: EnrollmentRecipient,
) {
  if (!isStillRelevant(timeSlot)) return;

  await notifyRecipients(
    [recipient],
    {
      title: "Inscrição removida",
      body: `Sua inscrição na aula ${describeTimeSlot(timeSlot)} foi removida pelo professor.`,
      url: "/",
    },
    untilClassEnds(timeSlot),
  );
}

export async function notifyTimeSlotDeleted(
  timeSlot: TimeSlotInfo,
  recipients: EnrollmentRecipient[],
) {
  if (recipients.length === 0 || !isStillRelevant(timeSlot)) return;

  await notifyRecipients(
    recipients,
    {
      title: "Aula cancelada",
      body: `A aula ${describeTimeSlot(timeSlot)} foi cancelada e sua inscrição foi removida.`,
      url: "/",
    },
    untilClassEnds(timeSlot),
  );
}

// Quem foi colocado numa quadra na montagem, e o nível dela. Pro aluno a
// turma é o nível — o número da quadra é coisa do admin.
export type CourtAssignedRecipient = EnrollmentRecipient & {
  classLevel: string | null;
};

export async function notifyCourtAssigned(
  timeSlot: TimeSlotInfo,
  recipients: CourtAssignedRecipient[],
) {
  if (recipients.length === 0 || !isStillRelevant(timeSlot)) return;

  await Promise.all(
    recipients.map(({ classLevel, ...recipient }) =>
      notifyRecipients(
        [recipient],
        {
          title: "Sua turma está definida",
          body: classLevel
            ? `Na aula ${describeTimeSlot(timeSlot)} sua turma é ${classLevel}.`
            : `As turmas da aula ${describeTimeSlot(timeSlot)} foram montadas — veja com quem você vai treinar.`,
          url: "/minhas-aulas",
        },
        untilClassEnds(timeSlot),
      ),
    ),
  );
}

// Cobrança continua valendo depois da aula: segura por 24h se o aparelho
// estiver offline, sem pressa de acordar o celular.
export function receiptReminderDelivery(
  enrollmentId: number,
): PushDeliveryOptions {
  return {
    TTL: REMINDER_TTL_SECONDS,
    urgency: "normal",
    topic: enrollmentTopic(enrollmentId),
  };
}

export function receiptReminderPayload(timeSlot: TimeSlotInfo): PushPayload {
  return {
    title: "Envie seu comprovante",
    body: `A aula ${describeTimeSlot(timeSlot)} terminou. Envie o comprovante de pagamento em Minhas aulas.`,
    url: "/minhas-aulas",
  };
}
