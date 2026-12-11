-- Níveis de aluno, convidado persistente e inscrição por horário.
--
-- * `ClassSession` (turma) se divide em `TimeSlot` (horário: data, início,
--   fim, trava) e `Court` (quadra: nível e capacidade). Cada turma antiga
--   vira uma quadra com o MESMO id, dentro do horário do seu dia/início.
-- * A inscrição passa a ser no horário (`timeSlotId`); a turma em que a
--   pessoa estava vira `courtId` (a fila continua por turma).
-- * Convidado que se inscreveu sozinho (tinha `guestCancelTokenHash`) vira
--   um `Guest` com o mesmo hash como código do aparelho — o código que o
--   navegador dele já guarda continua cancelando a vaga. Convidado inscrito
--   pelo admin fica como estava (`guestName`, legado).
-- * `User.level` e `Guest.level`: nível dado pelo admin.

-- Inscrição de quem ainda não tem nível: não ocupa vaga até o admin
-- classificar.
ALTER TYPE "EnrollmentStatus" ADD VALUE 'AWAITING_LEVEL';

-- CreateTable
CREATE TABLE "TimeSlot" (
    "id" SERIAL NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "lockAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Court" (
    "id" SERIAL NOT NULL,
    "timeSlotId" INTEGER NOT NULL,
    "classLevel" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 8,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Court_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guest" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "side" "Side" NOT NULL,
    "level" TEXT,
    "deviceTokenHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Guest_pkey" PRIMARY KEY ("id")
);

-- Um horário por dia/início. Turmas antigas do mesmo dia e início com fim
-- ou trava diferentes (editados turma a turma) ficam com o fim mais tarde e
-- a trava mais cedo.
INSERT INTO "TimeSlot" ("date", "startTime", "endTime", "lockAt", "createdAt", "updatedAt")
SELECT "date", "startTime", MAX("endTime"), MIN("lockAt"), MIN("createdAt"), CURRENT_TIMESTAMP
FROM "ClassSession"
GROUP BY "date", "startTime";

-- Cada turma antiga vira uma quadra com o mesmo id.
INSERT INTO "Court" ("id", "timeSlotId", "classLevel", "capacity", "createdAt", "updatedAt")
SELECT c."id", t."id", c."classLevel", c."capacity", c."createdAt", c."updatedAt"
FROM "ClassSession" c
JOIN "TimeSlot" t ON t."date" = c."date" AND t."startTime" = c."startTime";

SELECT setval(
  pg_get_serial_sequence('"Court"', 'id'),
  COALESCE((SELECT MAX("id") FROM "Court"), 0) + 1,
  false
);

-- Inscrição: da turma pro horário (+ a quadra, que era a turma).
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_classSessionId_fkey";
DROP INDEX "Enrollment_classSessionId_status_idx";
DROP INDEX "Enrollment_classSessionId_userId_key";

ALTER TABLE "Enrollment" ADD COLUMN "timeSlotId" INTEGER,
ADD COLUMN "courtId" INTEGER,
ADD COLUMN "classLevel" TEXT,
ADD COLUMN "guestId" INTEGER;

-- A turma antiga vira a turma da inscrição, e o nível dela o nível da
-- inscrição (a lista de espera é por nível).
UPDATE "Enrollment" e
SET "courtId" = e."classSessionId",
    "timeSlotId" = c."timeSlotId",
    "classLevel" = c."classLevel"
FROM "Court" c
WHERE c."id" = e."classSessionId";

ALTER TABLE "Enrollment" ALTER COLUMN "timeSlotId" SET NOT NULL;
ALTER TABLE "Enrollment" DROP COLUMN "classSessionId";

DROP TABLE "ClassSession";

-- Convidado sem conta que se inscreveu sozinho → `Guest`, com o código do
-- aparelho = o código de cancelamento que ele já tem guardado.
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_user_or_guest_check";

INSERT INTO "Guest" ("name", "side", "deviceTokenHash", "createdAt", "updatedAt")
SELECT "guestName", "side", "guestCancelTokenHash", "createdAt", CURRENT_TIMESTAMP
FROM "Enrollment"
WHERE "guestCancelTokenHash" IS NOT NULL AND "guestName" IS NOT NULL;

UPDATE "Enrollment" e
SET "guestId" = g."id", "guestName" = NULL
FROM "Guest" g
WHERE g."deviceTokenHash" = e."guestCancelTokenHash";

DROP INDEX "Enrollment_guestCancelTokenHash_key";
ALTER TABLE "Enrollment" DROP COLUMN "guestCancelTokenHash";

-- Exatamente um de usuário / convidado / convidado legado (o
-- enrollment-service também garante).
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_one_enrollee_check"
CHECK (num_nonnulls("userId", "guestId", "guestName") = 1);

-- Antes a mesma conta podia estar em duas turmas do mesmo horário; agora é
-- uma inscrição por horário. Fica uma por conta/horário: a que tem
-- comprovante, depois a confirmada, depois a mais antiga. As outras são
-- apagadas (e seus comprovantes, em cascata). A fila de espera não é
-- reencaixada aqui: a pessoa já está no horário pela inscrição que ficou.
DELETE FROM "Enrollment"
WHERE "id" IN (
  SELECT "id" FROM (
    SELECT e."id",
           ROW_NUMBER() OVER (
             PARTITION BY e."timeSlotId", e."userId"
             ORDER BY (r."id" IS NOT NULL) DESC,
                      (e."status" = 'CONFIRMED') DESC,
                      e."id"
           ) AS rn
    FROM "Enrollment" e
    LEFT JOIN "Receipt" r ON r."enrollmentId" = e."id"
    WHERE e."userId" IS NOT NULL
  ) ranked
  WHERE rn > 1
);

-- A fila continua por turma: cada turma antiga virou uma quadra e as
-- inscrições mantêm o status que tinham nela. Quem estava na lista de
-- espera sai da quadra (turma é de confirmados) e fica na espera do nível
-- dela.
UPDATE "Enrollment" SET "courtId" = NULL WHERE "status" = 'WAITLISTED';

-- AlterTable
ALTER TABLE "User" ADD COLUMN "level" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TimeSlot_date_startTime_key" ON "TimeSlot"("date", "startTime");

-- CreateIndex
CREATE INDEX "Court_timeSlotId_idx" ON "Court"("timeSlotId");

-- CreateIndex
CREATE UNIQUE INDEX "Guest_deviceTokenHash_key" ON "Guest"("deviceTokenHash");

-- CreateIndex
CREATE INDEX "Enrollment_timeSlotId_status_idx" ON "Enrollment"("timeSlotId", "status");

-- CreateIndex
CREATE INDEX "Enrollment_courtId_idx" ON "Enrollment"("courtId");

-- CreateIndex
CREATE INDEX "Enrollment_timeSlotId_classLevel_side_status_idx" ON "Enrollment"("timeSlotId", "classLevel", "side", "status");

-- CreateIndex
CREATE INDEX "Enrollment_guestId_idx" ON "Enrollment"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_timeSlotId_userId_key" ON "Enrollment"("timeSlotId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_timeSlotId_guestId_key" ON "Enrollment"("timeSlotId", "guestId");

-- AddForeignKey
ALTER TABLE "Court" ADD CONSTRAINT "Court_timeSlotId_fkey" FOREIGN KEY ("timeSlotId") REFERENCES "TimeSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_timeSlotId_fkey" FOREIGN KEY ("timeSlotId") REFERENCES "TimeSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
