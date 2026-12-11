-- Exclusão de conta por anonimização (LGPD art. 18): a linha do User fica,
-- sem dado pessoal, marcada com `deletedAt`.
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Conta excluída não tem mais Google nem celular+senha.
ALTER TABLE "User" DROP CONSTRAINT "User_login_method_check";
ALTER TABLE "User" ADD CONSTRAINT "User_login_method_check"
  CHECK ("googleId" IS NOT NULL OR ("phoneHash" IS NOT NULL AND "passwordHash" IS NOT NULL) OR "deletedAt" IS NOT NULL);
