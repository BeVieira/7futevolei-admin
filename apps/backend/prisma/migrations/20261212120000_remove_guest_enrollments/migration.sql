-- Fim do convidado: toda inscrição passa a ter conta (Google ou celular+senha).
-- Esta migration roda depois de `time_slots_levels_guests`, então o convidado
-- aqui é o `Guest` persistente (`guestId`) ou o legado só com nome
-- (`guestName`). Remover pelo app promove a lista de espera e avisa os alunos;
-- esta migration apaga o que sobrar sem reencaixar ninguém. Receipts de
-- inscrições apagadas saem junto (ON DELETE CASCADE).
DELETE FROM "Enrollment" WHERE "userId" IS NULL;

ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_one_enrollee_check";

-- DropForeignKey / DropIndex
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_guestId_fkey";
DROP INDEX "Enrollment_timeSlotId_guestId_key";
DROP INDEX "Enrollment_guestId_idx";

-- AlterTable
ALTER TABLE "Enrollment" DROP COLUMN "guestId",
DROP COLUMN "guestName",
ALTER COLUMN "userId" SET NOT NULL;

-- DropTable
DROP TABLE "Guest";
