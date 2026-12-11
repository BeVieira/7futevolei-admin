-- Login por celular + senha: a conta passa a poder existir sem Google.
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lockedUntil" TIMESTAMP(3),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passwordHash" TEXT,
ADD COLUMN     "phoneEncrypted" TEXT,
ADD COLUMN     "phoneHash" TEXT,
ADD COLUMN     "privacyAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "privacyNoticeVersion" TEXT,
ALTER COLUMN "googleId" DROP NOT NULL,
ALTER COLUMN "emailHash" DROP NOT NULL,
ALTER COLUMN "emailEncrypted" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_phoneHash_key" ON "User"("phoneHash");

-- Toda conta tem um jeito de entrar: Google ou celular + senha.
ALTER TABLE "User" ADD CONSTRAINT "User_login_method_check"
  CHECK ("googleId" IS NOT NULL OR ("phoneHash" IS NOT NULL AND "passwordHash" IS NOT NULL));

-- Hash e cifra do celular andam juntos.
ALTER TABLE "User" ADD CONSTRAINT "User_phone_pair_check"
  CHECK (("phoneHash" IS NULL) = ("phoneEncrypted" IS NULL));

-- E-mail: hash e cifra andam juntos (conta por celular não tem nenhum).
ALTER TABLE "User" ADD CONSTRAINT "User_email_pair_check"
  CHECK (("emailHash" IS NULL) = ("emailEncrypted" IS NULL));
