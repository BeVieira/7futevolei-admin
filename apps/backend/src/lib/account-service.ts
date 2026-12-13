import { prisma } from "./prisma";
import {
  AccountLockedError,
  InvalidCredentialsError,
  UserNotFoundError,
  registerFailedAttempt,
} from "./auth-service";
import { removeEnrollmentById } from "./enrollment-service";
import { verifyPassword } from "./password-hash";
import { deleteReceiptObject } from "./storage";

export class AdminAccountDeletionError extends Error {
  constructor() {
    super("Contas de admin não podem ser excluídas por aqui");
    this.name = "AdminAccountDeletionError";
  }
}

// Nome que sobra nas listas de aulas passadas.
export const DELETED_USER_NAME = "Conta removida";

// Exclusão de conta pelo próprio usuário (LGPD art. 18, VI), por
// **anonimização**: a linha do `User` fica — as inscrições de aulas passadas
// dependem dela (`onDelete: Restrict`) e servem de histórico de presença —,
// mas sem nenhum dado pessoal: nome, foto, e-mail, celular, senha, id do
// Google, lado e aceite do aviso são apagados. O que acontece:
//
// - Aparelhos de push e sessões são apagados.
// - Inscrições em aulas de hoje em diante são removidas pelo caminho normal
//   (promove a lista de espera e avisa quem subiu).
// - Comprovantes (arquivo no Storage e registro) são apagados: o arquivo
//   costuma trazer nome e dados bancários.
// - Inscrições de aulas passadas ficam, ligadas a "Conta removida".
//
// Quem tem senha confirma com ela (e erros contam pro bloqueio de login).
// Conta Google não tem senha: a sessão válida é a confirmação. Admin não
// exclui por aqui: o papel vem de `ADMIN_EMAILS` e a conta voltaria a ser
// admin no próximo login com o Google.
export async function deleteOwnAccount(
  userId: number,
  password: string | undefined,
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw new UserNotFoundError();
  if (user.role === "ADMIN") throw new AdminAccountDeletionError();

  if (user.passwordHash) {
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AccountLockedError(user.lockedUntil);
    }
    if (!password || !(await verifyPassword(password, user.passwordHash))) {
      await registerFailedAttempt(user.id);
      throw new InvalidCredentialsError();
    }
  }

  // Primeiro os push (pra remover a inscrição não mandar "você foi removido"
  // pro aparelho de quem está saindo) e as sessões (o acesso cai já).
  await prisma.$transaction([
    prisma.pushSubscription.deleteMany({ where: { userId } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const upcoming = await prisma.enrollment.findMany({
    where: { userId, timeSlot: { date: { gte: today } } },
    select: { id: true, timeSlotId: true },
  });
  for (const enrollment of upcoming) {
    await removeEnrollmentById(enrollment.timeSlotId, enrollment.id);
  }

  const receipts = await prisma.receipt.findMany({
    where: { enrollment: { userId } },
    select: { id: true, filePath: true },
  });
  // Foto enviada pelo próprio usuário: o arquivo também é dado pessoal.
  const uploadedPhoto = await prisma.user.findUnique({
    where: { id: userId },
    select: { photoUrl: true, photoUploaded: true },
  });

  await prisma.$transaction([
    prisma.receipt.deleteMany({
      where: { id: { in: receipts.map(r => r.id) } },
    }),
    prisma.user.update({
      where: { id: userId },
      data: {
        name: DELETED_USER_NAME,
        photoUrl: null,
        photoUploaded: false,
        googleId: null,
        emailHash: null,
        emailEncrypted: null,
        phoneHash: null,
        phoneEncrypted: null,
        passwordHash: null,
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
        preferredSide: null,
        levelId: null,
        privacyAcceptedAt: null,
        privacyNoticeVersion: null,
        deletedAt: new Date(),
      },
    }),
  ]);

  // Depois do commit: se a remoção do arquivo falhar, a conta já está
  // anonimizada (o arquivo órfão tem nome aleatório, sem link pra ninguém).
  await Promise.all(receipts.map(r => deleteReceiptObject(r.filePath)));
  if (uploadedPhoto?.photoUploaded && uploadedPhoto.photoUrl) {
    await deleteReceiptObject(uploadedPhoto.photoUrl);
  }

  console.log(`[account] usuário #${userId} excluído (anonimizado)`);
}
