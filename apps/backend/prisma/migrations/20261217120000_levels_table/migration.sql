-- Os níveis viram uma tabela (`Level`) em vez de texto solto em `User.level`,
-- `Court.classLevel` e `Enrollment.classLevel`: o banco passa a garantir que
-- só existe nível cadastrado, e renomear/reordenar/dividir um nível deixa de
-- exigir UPDATE em três tabelas.
--
-- O Avançado também é dividido em "Avançado A" e "Avançado B" (níveis
-- independentes: turma e aluno de um não entram no outro). Tudo que já era
-- "Avançado" (turmas, inscrições e alunos) vira "Avançado A"; o admin passa
-- pro B quem for, na aba Alunos.

-- CreateTable
CREATE TABLE "Level" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Level_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Level_name_key" ON "Level"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Level_position_key" ON "Level"("position");

-- Ordem do mais fraco pro mais forte.
INSERT INTO "Level" ("name", "position", "updatedAt") VALUES
  ('Iniciante', 1, CURRENT_TIMESTAMP),
  ('Intermediário', 2, CURRENT_TIMESTAMP),
  ('Avançado B', 3, CURRENT_TIMESTAMP),
  ('Avançado A', 4, CURRENT_TIMESTAMP);

-- AlterTable
ALTER TABLE "User" ADD COLUMN "levelId" INTEGER;
ALTER TABLE "Court" ADD COLUMN "levelId" INTEGER;
ALTER TABLE "Enrollment" ADD COLUMN "levelId" INTEGER;

-- Backfill pelo nome. Um texto que não bate com nenhum nível derruba a
-- migration (em vez de virar "sem nível" em silêncio).
UPDATE "User" u SET "levelId" = l."id"
  FROM "Level" l
 WHERE l."name" = CASE WHEN u."level" = 'Avançado' THEN 'Avançado A' ELSE u."level" END;

UPDATE "Court" c SET "levelId" = l."id"
  FROM "Level" l
 WHERE l."name" = CASE WHEN c."classLevel" = 'Avançado' THEN 'Avançado A' ELSE c."classLevel" END;

UPDATE "Enrollment" e SET "levelId" = l."id"
  FROM "Level" l
 WHERE l."name" = CASE WHEN e."classLevel" = 'Avançado' THEN 'Avançado A' ELSE e."classLevel" END;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE "level" IS NOT NULL AND "levelId" IS NULL)
     OR EXISTS (SELECT 1 FROM "Court" WHERE "levelId" IS NULL)
     OR EXISTS (SELECT 1 FROM "Enrollment" WHERE "classLevel" IS NOT NULL AND "levelId" IS NULL)
  THEN
    RAISE EXCEPTION 'Existe nível em texto sem nível correspondente na tabela Level';
  END IF;
END $$;

ALTER TABLE "Court" ALTER COLUMN "levelId" SET NOT NULL;

-- Índices que apontavam pro texto.
DROP INDEX "Court_timeSlotId_idx";
DROP INDEX "Enrollment_timeSlotId_classLevel_side_status_idx";

ALTER TABLE "User" DROP COLUMN "level";
ALTER TABLE "Court" DROP COLUMN "classLevel";
ALTER TABLE "Enrollment" DROP COLUMN "classLevel";

-- CreateIndex
CREATE INDEX "Court_timeSlotId_levelId_idx" ON "Court"("timeSlotId", "levelId");

-- CreateIndex
CREATE INDEX "Enrollment_timeSlotId_levelId_side_status_idx" ON "Enrollment"("timeSlotId", "levelId", "side", "status");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Court" ADD CONSTRAINT "Court_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
