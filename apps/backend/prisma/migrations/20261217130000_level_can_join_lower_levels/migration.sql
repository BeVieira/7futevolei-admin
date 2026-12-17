-- Nível que também entra em turma de nível mais fraco (o Avançado A não
-- atrapalha as turmas de baixo). É uma marca na tabela: ligar ou desligar pra
-- outro nível é um UPDATE, sem mexer no código.
ALTER TABLE "Level" ADD COLUMN "canJoinLowerLevels" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Level" SET "canJoinLowerLevels" = true WHERE "name" = 'Avançado A';
