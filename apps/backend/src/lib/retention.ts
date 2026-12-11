import { prisma } from "./prisma";
import { deleteReceiptObject } from "./storage";

// Quanto tempo o comprovante de pagamento (arquivo + registro) fica depois
// da aula. Passado esse prazo ele não tem mais função (o pagamento já foi
// conferido) e o arquivo costuma trazer nome e dados bancários — minimização
// (LGPD art. 6º, III) e limitação de armazenamento. Configurável pra a
// organização ajustar se a contabilidade pedir mais.
const DEFAULT_RECEIPT_RETENTION_DAYS = 365;

// Por execução: o job roda de tempos em tempos, então um acúmulo grande
// (primeira execução) é drenado em várias chamadas sem estourar o tempo.
const BATCH_SIZE = 200;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function receiptRetentionDays(): number {
  const days = Number(process.env.RECEIPT_RETENTION_DAYS);
  return Number.isFinite(days) && days > 0 ? days : DEFAULT_RECEIPT_RETENTION_DAYS;
}

export type RetentionResult = {
  receiptsDeleted: number;
  sessionsDeleted: number;
};

// Apaga comprovantes de aulas mais antigas que o prazo e as sessões de login
// vencidas. A inscrição (histórico de presença) fica. Idempotente.
export async function runRetention(
  now: Date = new Date(),
): Promise<RetentionResult> {
  const cutoff = new Date(now.getTime() - receiptRetentionDays() * MS_PER_DAY);

  const old = await prisma.receipt.findMany({
    where: { enrollment: { classSession: { date: { lt: cutoff } } } },
    select: { id: true, filePath: true },
    take: BATCH_SIZE,
  });

  await prisma.receipt.deleteMany({ where: { id: { in: old.map(r => r.id) } } });
  await Promise.all(old.map(r => deleteReceiptObject(r.filePath)));

  const sessions = await prisma.session.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  return { receiptsDeleted: old.length, sessionsDeleted: sessions.count };
}
