import { enrollmentApi } from "./api";
import {
  AdminEnrollee,
  DeviceGuest,
  EnrollmentStatus,
  GuestMergeResult,
  AdminEnrollmentSummary,
  GuestEnrollee,
  GuestEnrollmentSummary,
  MyEnrollmentSummary,
  Side,
} from "./types";

// Códigos de convidado deste aparelho. O primeiro é o código do aparelho:
// vai junto em toda inscrição sem conta, e é por ele que o backend reconhece
// a mesma pessoa (e o nível que o admin deu a ela) — além de ser o jeito de
// ver e cancelar a vaga. Aparelhos de antes dos convidados cadastrados podem
// ter outros códigos antigos (um por inscrição), que continuam valendo pra
// cancelar. Limpar os dados do navegador perde os códigos: aí só o admin
// remove, e a próxima inscrição nasce como um convidado novo.
const GUEST_TOKENS_KEY = "guestEnrollmentTokens";
// Os mais recentes bastam (as aulas antigas já passaram); o backend aceita
// até 100 por consulta.
const MAX_GUEST_TOKENS = 50;
// "Não sou eu" do convite pra juntar os convidados deste aparelho ao perfil:
// guarda o código do aparelho recusado (um código novo pergunta de novo).
const GUEST_CLAIM_DISMISSED_KEY = "7futevolei:guest-claim-dismissed";
// Último nome/lado usados sem conta, pra não digitar de novo toda semana.
const GUEST_PROFILE_KEY = "guestEnrollmentProfile";

function enrollMeInTimeSlot(timeSlotId: number) {
  return enrollmentApi.enrollMeInTimeSlot(timeSlotId);
}

function cancelMyEnrollmentInTimeSlot(timeSlotId: number) {
  return enrollmentApi.cancelMyEnrollmentInTimeSlot(timeSlotId);
}

function adminEnrollInTimeSlot(timeSlotId: number, enrollee: AdminEnrollee) {
  return enrollmentApi.adminEnrollInTimeSlot(timeSlotId, enrollee);
}

// Inscreve sem conta mandando o código do aparelho (se houver) e guarda o
// código devolvido na frente da lista (e o nome/lado pra próxima vez).
async function enrollGuestInTimeSlot(
  timeSlotId: number,
  enrollee: GuestEnrollee,
) {
  const [deviceToken = null] = readGuestTokens();
  const { cancelToken } = await enrollmentApi.enrollGuestInTimeSlot(
    timeSlotId,
    enrollee,
    deviceToken,
  );
  writeGuestTokens([
    cancelToken,
    ...readGuestTokens().filter(t => t !== cancelToken),
  ]);
  writeGuestProfile(enrollee);
}

// Cancelar não esquece o código: o do aparelho continua identificando o
// convidado nas próximas inscrições (a consulta esquece os que não têm mais
// inscrição nenhuma).
function cancelGuestEnrollmentInTimeSlot(
  timeSlotId: number,
  cancelToken: string,
) {
  return enrollmentApi.cancelGuestEnrollmentInTimeSlot(timeSlotId, cancelToken);
}

// Consulta as inscrições dos códigos guardados e esquece os códigos antigos
// que não voltam (o admin removeu, o horário foi excluído). O código do
// aparelho (o primeiro) nunca é esquecido: sem inscrição agora, ele ainda
// identifica o convidado na próxima.
async function getGuestEnrollments(): Promise<GuestEnrollmentSummary[]> {
  const tokens = readGuestTokens();
  if (tokens.length === 0) return [];

  const found = await enrollmentApi.lookupGuestEnrollments(tokens);
  const alive = new Set(found.map(e => e.cancelToken));
  const [deviceToken] = tokens;
  if (tokens.some(t => t !== deviceToken && !alive.has(t))) {
    // Relê o storage: uma inscrição feita durante a consulta não é perdida.
    writeGuestTokens(
      readGuestTokens().filter(
        (t, i) => i === 0 || alive.has(t) || !tokens.includes(t),
      ),
    );
  }
  return found;
}

// Os convidados deste aparelho — o que o app oferece juntar ao perfil de
// quem acabou de logar. Sem código guardado, nem chama o backend.
async function getDeviceGuests(): Promise<DeviceGuest[]> {
  const tokens = readGuestTokens();
  if (tokens.length === 0) return [];
  return enrollmentApi.lookupDeviceGuests(tokens);
}

// Junta os convidados deste aparelho à conta logada. Deu tudo certo (sem
// inscrição presa no convidado), os códigos não servem mais pra nada e são
// esquecidos; com sobra, ficam — ainda cancelam aquelas vagas de convidado.
async function claimDeviceGuests(): Promise<GuestMergeResult> {
  const tokens = readGuestTokens();
  const result = await enrollmentApi.claimDeviceGuests(tokens);
  if (result.conflicts === 0) writeGuestTokens([]);
  return result;
}

function isGuestClaimDismissed(): boolean {
  try {
    const [deviceToken] = readGuestTokens();
    return (
      deviceToken !== undefined &&
      localStorage.getItem(GUEST_CLAIM_DISMISSED_KEY) === deviceToken
    );
  } catch {
    return false;
  }
}

function dismissGuestClaim(): void {
  try {
    const [deviceToken] = readGuestTokens();
    if (deviceToken)
      localStorage.setItem(GUEST_CLAIM_DISMISSED_KEY, deviceToken);
  } catch {
    // Sem storage, o convite volta na próxima visita.
  }
}

function hasGuestEnrollments(): boolean {
  return readGuestTokens().length > 0;
}

function findGuestEnrollmentInTimeSlot(
  guestEnrollments: GuestEnrollmentSummary[],
  timeSlotId: number,
): GuestEnrollmentSummary | null {
  return guestEnrollments.find(e => e.timeSlotId === timeSlotId) ?? null;
}

// `localStorage` pode lançar (modo privado/bloqueado): sem ele a inscrição
// funciona, só não dá pra cancelar depois por este aparelho.
function readGuestTokens(): string[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(GUEST_TOKENS_KEY) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === "string")
      : [];
  } catch {
    return [];
  }
}

function writeGuestTokens(tokens: string[]) {
  try {
    localStorage.setItem(
      GUEST_TOKENS_KEY,
      JSON.stringify(tokens.slice(0, MAX_GUEST_TOKENS)),
    );
  } catch {
    // Idem.
  }
}

function readGuestProfile(): Partial<GuestEnrollee> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(GUEST_PROFILE_KEY) ?? "{}",
    );
    if (typeof parsed !== "object" || parsed === null) return {};
    const { guestName, side } = parsed as Record<string, unknown>;
    return {
      guestName: typeof guestName === "string" ? guestName : undefined,
      side: side === "LEFT" || side === "RIGHT" ? side : undefined,
    };
  } catch {
    return {};
  }
}

function writeGuestProfile(profile: GuestEnrollee) {
  try {
    localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Sem storage só não pré-preenche da próxima vez.
  }
}

function removeEnrollment(timeSlotId: number, enrollmentId: number) {
  return enrollmentApi.removeEnrollment(timeSlotId, enrollmentId);
}

function getMyEnrollments() {
  return enrollmentApi.getMyEnrollments();
}

function sideLabel(side: Side): string {
  return side === "LEFT" ? "Esquerda" : "Direita";
}

function statusLabel(status: EnrollmentStatus): string {
  switch (status) {
    case "CONFIRMED":
      return "Confirmado";
    case "WAITLISTED":
      return "Lista de espera";
    case "AWAITING_LEVEL":
      return "Aguardando nível";
  }
}

// A inscrição do usuário logado num horário, a partir de "minhas aulas" —
// é assim que a tela pública sabe se mostra "Quero participar" ou
// "Cancelar minha vaga" (a lista pública só tem nomes).
function findMyEnrollmentInTimeSlot(
  myEnrollments: MyEnrollmentSummary[],
  timeSlotId: number,
): MyEnrollmentSummary | null {
  return myEnrollments.find(e => e.timeSlot.id === timeSlotId) ?? null;
}

// Sem conta: convidado cadastrado ou legado.
function isGuest(enrollment: AdminEnrollmentSummary): boolean {
  return enrollment.userId === null;
}

export const enrollmentService = {
  enrollMeInTimeSlot,
  cancelMyEnrollmentInTimeSlot,
  adminEnrollInTimeSlot,
  enrollGuestInTimeSlot,
  cancelGuestEnrollmentInTimeSlot,
  getGuestEnrollments,
  getDeviceGuests,
  claimDeviceGuests,
  isGuestClaimDismissed,
  dismissGuestClaim,
  hasGuestEnrollments,
  findGuestEnrollmentInTimeSlot,
  readGuestProfile,
  removeEnrollment,
  getMyEnrollments,
  sideLabel,
  statusLabel,
  findMyEnrollmentInTimeSlot,
  isGuest,
};
