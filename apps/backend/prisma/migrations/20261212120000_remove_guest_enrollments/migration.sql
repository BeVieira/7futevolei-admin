-- Fim do convidado: toda inscrição passa a ter conta (Google ou celular+senha).
-- ANTES de aplicar em produção, rode `list-guest-enrollments.ts` e remova pelo
-- app os convidados de turmas futuras: remover pelo app promove a lista de
-- espera e avisa os alunos; esta migration apaga o que sobrar sem reencaixar
-- ninguém. Receipts de inscrições apagadas saem junto (ON DELETE CASCADE).
DELETE FROM "Enrollment" WHERE "userId" IS NULL;

ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_user_or_guest_check";

-- DropIndex
DROP INDEX "Enrollment_guestCancelTokenHash_key";

-- AlterTable
ALTER TABLE "Enrollment" DROP COLUMN "guestCancelTokenHash",
DROP COLUMN "guestName",
ALTER COLUMN "userId" SET NOT NULL;
