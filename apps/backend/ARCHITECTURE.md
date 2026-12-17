# Arquitetura do backend

Express + TypeScript + Prisma. Este documento cobre **como o código é
estruturado e por quê** — as regras de negócio em si (como funciona o
rebalanceamento de vagas, a trava de lista, etc.) estão em
`../../DOMAIN_RULES.md`, na raiz do monorepo, porque são conhecimento sobre
o produto, não sobre a organização do código.

## Camadas

```
src/
  routes/          # Express Router + doc OpenAPI, um arquivo por recurso
    time-slot.routes.ts       # horários (timeSlotRouter) e quadras (courtRouter, /api/courts)
    student.routes.ts         # alunos do admin: lista as contas e dá o nível a cada uma
    level.routes.ts           # GET /api/levels: níveis ativos, na ordem (público)
    user.routes.ts            # edição do próprio perfil
    job.routes.ts             # jobs chamados pelo cron externo (lembrete de comprovante)
  controllers/     # um handler por endpoint: valida, chama lib/, serializa a resposta
    time-slot.controller.ts
    student.controller.ts
    level.controller.ts
  schemas/         # validação de payload com Zod
    time-slot.schema.ts
    student.schema.ts
    level.schema.ts           # `levelIdSchema`: id de um nível (existir/estar ativo é checado em lib/levels.ts)
  lib/             # regra de negócio + utilitários compartilhados
    enrollment-service.ts     # inscrever/cancelar/remover; turma por nível, espera por nível, aguardando nível
    time-slot-service.ts      # postar rascunho, editar/excluir horário, acrescentar/editar/remover quadra
    class-session-lock.ts     # cálculo de trava de lista e fim da aula (data + horário)
    levels.ts                 # tabela `Level`: `LevelDto` da API, lista de ativos, `requireActiveLevel`, regra de elegibilidade (`levelsOpenTo`)
    prisma.ts                 # instância única do PrismaClient
    asyncHandler.ts           # adapta handler async pro Express
    swagger.ts                # schemas OpenAPI compartilhados
    push-service.ts           # inscrições e envio de Web Push (VAPID)
    enrollment-notifications.ts # textos + disparo best-effort dos avisos de inscrição
    class-opening-notifications.ts # aviso "turmas abertas" (botão do admin, broadcast + registro anti-spam)
    google-auth.ts            # valida o ID token do Google (login)
    login-nonce.ts            # tentativas de login do fluxo de redirect (nonce)
    auth-service.ts           # upsert do User, emissão/renovação/revogação da sessão
    requireAuth.ts            # middlewares requireAuth / requireAdmin
    requireCronSecret.ts      # middleware das rotas de job (Bearer CRON_SECRET)
    receipt-reminders.ts      # job de lembrete de comprovante (rota + intervalo local)
    account-service.ts        # exclusão da própria conta (anonimização)
    retention.ts              # job de retenção: comprovantes antigos e sessões vencidas
  types/
    express.d.ts   # tipa res.locals.user (preenchido pelos middlewares de auth)
  index.ts         # monta o Express app, CORS, /health, /docs, error handler
```

Fluxo de uma requisição:

```
routes (Express) → controller (valida com schema, chama lib) → lib (Prisma) → Postgres
```

Ao adicionar um recurso novo, replique o padrão: schema Zod → controller com
as funções do CRUD → arquivo de rotas (com comentários `@openapi`) → monte o
router em `src/index.ts`. Schemas OpenAPI reutilizáveis (`TimeSlotSummary`,
`Court`, `AdminEnrollment`, ...) ficam centralizados em `lib/swagger.ts`, não duplicados
em cada rota.

## `asyncHandler`: por que todo handler passa por ele

Handlers de rota são `async`. Sem tratamento, uma `Promise` rejeitada dentro
de um handler do Express **não** cai automaticamente no middleware de erro
— ela vira uma unhandled rejection silenciosa. `asyncHandler` resolve isso
de um jeito só, no ponto de registro da rota:

```ts
export function asyncHandler(handler: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res, next).catch(next);
  };
}
```

Todo `timeSlotRouter.get/post/patch/delete` (e dos demais routers) embrulha o controller com
`asyncHandler(...)` — nunca registre um handler async sem ele.

## Ordem das rotas: estáticas antes de `:id`

`GET /dates` precisa estar registrada **antes** de `GET /:id`. Rotas
Express são tentadas na ordem de registro, e `:id` casa com qualquer
segmento — incluindo o literal `"dates"`. Se a ordem fosse invertida,
`GET /api/time-slots/dates` cairia no handler de `getTimeSlotById` em vez
de `listTimeSlotDatesByMonth`. Essa regra vale para qualquer rota
estática nova que comece com o mesmo prefixo de uma rota `:param`.

## Autenticação: `requireAuth`/`requireAdmin` por rota, não por router inteiro

Três peças, cada uma num arquivo de `lib/`:

- **`google-auth.ts`** — integração externa: `verifyGoogleCredential`
  valida o ID token do Google Identity Services (`google-auth-library`,
  `aud` = `GOOGLE_CLIENT_ID`, só e-mail verificado) e devolve o
  `GoogleProfile` mais o `nonce` do token. Sem `GOOGLE_CLIENT_ID` lança
  `GoogleLoginNotConfiguredError` (o callback redireciona com
  `?erro=configuracao` — ver "Funcionalidade que depende de variável de
  ambiente", abaixo).
- **`auth-service.ts`** — regra da sessão: `upsertUserFromGoogle` (upsert
  por `googleId`, não sobrescreve `name`, papel recalculado por
  `ADMIN_EMAILS` e mudança de papel no log), `issueSession`,
  `refreshSession`, `invalidateSession`, `isSessionActive` e
  `toUserProfile` (o shape `{ id, name, email, photoUrl, role }` que
  `/auth/refresh`, `/auth/me` e `PATCH /users/me`
  devolvem). Detalhes da sessão em "Sessão: uma linha de `Session` por
  aparelho", abaixo.
- **`email-crypto.ts`** — o banco nunca guarda o e-mail em texto, só:
  `hashEmail` (HMAC-SHA256, `EMAIL_HASH_KEY`) em `User.emailHash` —
  unicidade da conta Google, papel por `ADMIN_EMAILS` (hash contra hash) e
  busca do admin por e-mail **inteiro** —; e `encryptEmail`/`decryptEmail`
  (AES-256-GCM, `EMAIL_ENCRYPTION_KEY`) em `User.emailEncrypted`, só pra
  devolver o e-mail no perfil (`toUserProfile`). Chaves obrigatórias, o
  backend não sobe sem. As primitivas (HMAC, AES-GCM, formato
  `v1:iv:tag:ct`) ficam em **`pii-crypto.ts`**, compartilhadas com o celular.
- **`phone.ts`, `phone-crypto.ts`** — celular brasileiro: qualquer máscara
  vira E.164 (`+55DDD9XXXXXXXX`, só celular com DDD) antes de tudo.
  `hashPhone` (HMAC, `PHONE_HASH_KEY`) em `User.phoneHash` é o identificador
  do login; `encryptPhone`/`decryptPhone` (`PHONE_ENCRYPTION_KEY`) só pra
  mostrar mascarado (`maskPhone`). O número nunca vai pro log.
- **`password-hash.ts`** — scrypt (N=2^15, r=8, p=3) com salt aleatório por
  senha, formato `scrypt$v1$N$r$p$salt$hash` (`needsRehash` regrava no login
  se os parâmetros mudarem); `verifyAgainstDummy` gasta o tempo de um scrypt
  quando o celular não existe. Sem dependência nova.
- **Conta por celular (`auth-service.ts`)** — `registerWithPhone`,
  `loginWithPhone` (5 erros seguidos bloqueiam 15 min: `failedLoginCount` +
  `lockedUntil`; mesma resposta pra celular inexistente e senha errada),
  `changePassword` (derruba as sessões dos outros aparelhos),
  `adminResetPassword` (senha provisória aleatória, mostrada uma vez,
  `mustChangePassword`, derruba todas as sessões). Conta por celular não tem
  e-mail, logo é sempre `STUDENT`. `mustChangePassword` só é imposto pelo
  front (limitação conhecida). Rotas: `POST /api/auth/register`,
  `/login-phone`, `/change-password`, `POST /api/users/:id/reset-password`
  (admin); a busca do admin também acha por celular inteiro.
- **`requireAuth.ts`** — os dois middlewares Express. Ambos leem o cookie
  `access_token`, verificam assinatura e conferem `isSessionActive` (o
  `jti` do token ainda é o vigente no banco), respondendo `401` se
  ausente/inválido/revogado:
  - `requireAuth` — qualquer usuário logado (aluno ou admin);
  - `requireAdmin` — idem, mais `role === "ADMIN"`, senão `403`.

  Os dois seguem com `res.locals.user = { id, role }` (`SessionUser`,
  tipado em `src/types/express.d.ts`). O controller lê a identidade **só**
  dali — nunca de um id ou nome vindo do payload:

  ```ts
  await cancelEnrollment(id, res.locals.user.id);
  ```

`POST /api/auth/refresh` (controller `refresh`, sem middleware — é o
próprio refresh token, cookie `refresh_token` com path restrito a
`/api/auth`, que autentica essa rota) usa `refreshSession` pra validar o
refresh token e emitir um par novo, invalidando o par anterior — é assim
que o front renova a sessão sem pedir login de novo quando o access token
de 5min expira.

### Sessão: uma linha de `Session` por aparelho

Cada login cria um registro em `Session` (`id` = `sid` no token,
`accessJti`, `refreshJti`, `previousRefreshJti`, `lastUsedAt`,
`expiresAt`); o JWT leva `{ sub: userId, role, jti, sid, type }`,
assinado e verificado com `HS256` fixo. Multi-sessão: logar no celular não
derruba o computador.

- **`isSessionActive`** busca a sessão pela PK (`sid`) e confere que o
  `jti` do access token é o `accessJti` gravado — é o que torna o JWT
  revogável antes de expirar. Os middlewares continuam devolvendo só
  `res.locals.user = { id, role }`.
- **`refreshSession`** é um compare-and-swap: `updateMany({ where: { id,
  refreshJti: <apresentado> } })` só rotaciona se o refresh ainda for o
  vigente. O refresh da rotação anterior (`previousRefreshJti`) ainda é
  aceito por 10s (`REFRESH_REUSE_GRACE_MS`) e recebe o par vigente
  **reassinado** (mesmos `jti`, sem rotacionar de novo) — cobre duas abas
  renovando juntas e o PWA do iOS que perdeu a resposta da renovação ao ir
  pro segundo plano. Qualquer outro refresh não vigente (o anterior fora
  da janela, ou um mais velho) é tratado como **reuso de token** e apaga a
  sessão inteira — `InvalidSessionError` (401 + limpa os cookies). O **papel é recalculado** de `ADMIN_EMAILS` a cada renovação
  (e gravado no `User` se mudou), nunca copiado do token antigo.
- **Validade do refresh por papel** (`REFRESH_TTL_MS_BY_ROLE`): aluno 90
  dias, admin 30. O cookie acompanha (`SessionTokens.refreshMaxAgeMs`).
- **`invalidateSession`** (logout) apaga só a sessão do token apresentado.
  `issueSession` aproveita o login pra apagar as sessões vencidas
  (`expiresAt`) daquele usuário.
- O `jti` fica puro no banco, sem hash: sozinho ele não vira token — falta
  a assinatura com `JWT_SECRET`, que não está no banco.

### Login com Google: fluxo de redirect com nonce

Só existe uma porta de login: o **fluxo de redirect** do Google Identity
Services (motivo em `apps/frontend/ARCHITECTURE.md`). Não há rota que
aceite um ID token em JSON — ela aceitaria token sem nonce (um token
capturado poderia ser reapresentado). Duas rotas, com a regra em
`lib/login-nonce.ts`:

1. `POST /google/nonce` — cria uma tentativa (`LoginNonce`, 10 min): um
   **segredo** aleatório vai **só** pro cookie `login_nonce` (httpOnly,
   `SameSite=None; Secure`, path `/api/auth/google`); o JSON devolve só o
   **nonce** (SHA-256 do segredo), que o front passa pro Google e o Google
   embute no ID token. O segredo nunca fica acessível ao JavaScript.
2. `POST /google/callback` — o `login_uri`. Recebe um **formulário**
   (`express.urlencoded` só nessa rota), valida o ID token e exige que o
   `nonce` dele seja o hash do segredo do cookie **deste** navegador e uma
   tentativa pendente; consome a tentativa (uso único, `deleteMany`
   condicionado), abre a sessão e responde 303 pra `/login?status=ok`. Sem
   o cookie (outro navegador, cookie recusado, tentativa vencida ou já
   usada): nenhuma sessão, 303 pra `/login?erro=tentativa-expirada`.

Por que o cookie é `SameSite=None`: o POST do Google pro callback é uma
navegação cross-site, e um cookie `Lax` não vai nela (a exceção "Lax+POST"
de 2 minutos é só do Chrome e só pra cookie sem `SameSite` declarado). Por
isso também o double-submit `g_csrf_token` do próprio Google não é usado.
Consequência: o Safari não grava cookie `Secure` em `http://localhost`,
então nele o login só funciona por HTTPS (túnel) — Chrome e Firefox aceitam
`Secure` em localhost.

O que isso impede: um site (ou link) que leve a vítima a logar e faça o
navegador dela postar um ID token pro nosso callback não abre sessão em
lugar nenhum além do navegador da própria vítima, e só se ela mesma pediu
aquela tentativa; o ID token de outra conta postado no navegador da vítima
(login forjado) não bate com o cookie dela.

Os erros do callback viram códigos em `/login?erro=<código>` via
`toLoginErrorCode`: `InvalidGoogleCredentialError` → `credencial`,
`InvalidLoginNonceError` → `tentativa-expirada`,
`GoogleLoginNotConfiguredError` → `configuracao`, `P2002` de e-mail já
usado por outra conta Google → `email-em-uso`.

### `trust proxy` e rate limit

Os rate limits (login, push) contam por `req.ip`. Atrás de proxy, o Express
só lê o IP real do `X-Forwarded-For` se souber quantos saltos confiar:
`TRUST_PROXY_HOPS` (env, padrão 0) vira `app.set("trust proxy", N)` em
`src/index.ts`. Valor errado pra menos = todo mundo com o IP do proxy
(limite global); pra mais = cliente forja o IP no header. Como conferir em
produção está no `DEPLOY.md`.

### Busca de alunos: SQL cru com escape de LIKE

`GET /api/students` lista as contas (`User`, menos as excluídas) com
`$queryRaw`, `ILIKE ... ESCAPE '!'` e o termo escapado (`escapeLikePattern`:
`%`, `_` e `!`), em vez do `contains` do Prisma — assim o que o admin digita
é buscado literalmente; também acha pelo e-mail ou celular inteiro (hash).
Cada linha traz o nível (`{ id, name }` ou `null`, com `LEFT JOIN "Level"`), o celular mascarado e a data do último horário em
que a pessoa se inscreveu. Sem `search`, devolve até 500 (a tela "Alunos" filtra no
aparelho); com `search`, até 30 (a busca de inscrever).

### Visão pública × visão do admin no detalhe do horário

`GET /api/time-slots/:id` é público e devolve só nome e lado de cada
inscrição. O admin usa `GET /api/time-slots/:id/admin` (`requireAdmin`),
que acrescenta `userId`, o nível, a quadra montada (`courtId`) e o
comprovante. Foi uma rota própria, e não a rota pública lendo a sessão de
forma opcional, porque o cookie do access token expira junto com o token
(5 min): depois disso o navegador simplesmente não manda cookie nenhum, a
leitura opcional enxergaria um anônimo e devolveria a visão pública **sem
erro** — e o front só renova a sessão quando recebe 401. Com
`requireAdmin`, a falta de cookie vira 401, o front renova e repete.

Rotas públicas, de aluno e de admin convivem no **mesmo** `Router`
(`timeSlotRouter`), então o middleware entra como argumento extra
**por rota**, não como `router.use(...)` no arquivo inteiro — mesmo
padrão já usado por `uploadReceiptFile`. Quando os dois aparecem juntos,
o de auth vem primeiro (não faz sentido receber o arquivo de quem nem
está logado):

```ts
timeSlotRouter.delete(
  "/:id",
  requireAdmin,
  asyncHandler(deleteTimeSlotHandler),
);

timeSlotRouter.post(
  "/:id/enrollments/:enrollmentId/receipt",
  requireAuth,
  uploadReceiptFile,
  asyncHandler(submitReceipt),
);
```

`studentRouter` (`/api/students`, tudo `requireAdmin`: lista/busca e
`PUT /users/:id/level`) e `userRouter` (`/api/users`: `PATCH /me` — o
próprio usuário troca o nome/lado — com `requireAuth`; busca e reset de
senha, `requireAdmin`) seguem o mesmo padrão.

Os middlewares são `async` (conferem `isSessionActive` no banco), mas
tratam os próprios erros com `try/catch` internamente — por isso não
precisam de `asyncHandler` como os demais handlers assíncronos, que deixam
o `catch(next)` do `asyncHandler` reportar o erro. Ao proteger uma rota
nova: adicione `requireAuth` ou `requireAdmin` nesse mesmo lugar (antes
do `asyncHandler(handler)`) e marque `security: [{ cookieAuth: [] }]` + a
resposta `401` (e `403`, se for `requireAdmin`) no bloco `@openapi`
correspondente.

## Erros: uma classe por regra, um `instanceof` por controller

Regra de negócio que pode falhar de um jeito específico vira uma classe de
erro exportada de `lib/`, não uma string solta:

```ts
// lib/enrollment-service.ts
export class EnrollmentNotFoundError extends Error { ... }
export class TimeSlotLockedError extends Error { ... }
```

O controller decide o HTTP status certo checando o tipo, nunca a mensagem:

```ts
} catch (error) {
  if (error instanceof EnrollmentNotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof TimeSlotLockedError) {
    res.status(409).json({ error: error.message });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  throw error; // deixa o error handler global (src/index.ts) responder 500
}
```

O `time-slot.controller.ts` concentra esse mapeamento num helper só,
`respondWithKnownError(res, error)` (409 pras regras de negócio, 404 pros
"não encontrado"), porque quase todo handler dele pode receber os mesmos
erros. Uma regra nova desse controller entra lá.

Ao adicionar uma regra nova que deve rejeitar com um status específico:
crie a classe de erro perto de onde a regra é decidida (`lib/`), lance-a
ali, e adicione **um** bloco `instanceof` no controller que chama essa
função — nunca decida o status dentro do `lib/` (que não conhece HTTP).

## Transações: `Serializable` + retry, não "confiar que não vai colidir"

`enrollment-service.ts` e `time-slot-service.ts` só mexem em
`Enrollment`/`Court`/`TimeSlot` dentro de
`prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })`
(o atalho é `inSerializableTransaction(tx => ...)`, que já embrulha no
retry). Motivo: duas pessoas podem se inscrever no mesmo instante na última
vaga de um lado do horário — sem isolamento serializável, ambas leriam "ainda tem
vaga" antes de qualquer uma commitar, e as duas seriam confirmadas,
estourando a capacidade.

`Serializable` no Postgres detecta esse conflito e aborta uma das duas
transações com o erro `P2034`. `withSerializableRetry` reexecuta
automaticamente (até `MAX_SERIALIZATION_RETRIES`, hoje 3) só esse tipo de
erro — qualquer outro erro (validação, não encontrado, trava de lista)
propaga na hora, sem retry:

```ts
async function withSerializableRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const isSerializationFailure =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
      if (!isSerializationFailure || attempt >= MAX_SERIALIZATION_RETRIES) throw error;
    }
  }
}
```

Toda função que muda estado (`enrollInTimeSlot`, `cancelEnrollment`,
`removeEnrollmentById` em `enrollment-service.ts`; `createTimeSlotsWithEnrollees`,
`deleteTimeSlotAndNotify`, `addCourtToTimeSlot`, `updateCourt`, `deleteCourt` em
`time-slot-service.ts`) segue esse mesmo formato, via `inSerializableTransaction`.
Tudo que muda as vagas de uma turma (turma nova/removida, capacidade,
nível de turma vazia) reprocessa a espera daquele nível na mesma
transação (ver "Turma por nível", abaixo).
Uma função nova que lê-then-escreve com uma invariante a proteger (capacidade,
unicidade, etc.) deve seguir o mesmo padrão, não um `prisma.enrollment.create`
solto fora de transação.

O retry não cobre violação de índice único (`P2002`): duas inscrições da
mesma pessoa no mesmo horário ao mesmo tempo (clique duplo, duas abas)
passam as duas pela checagem de "já inscrito" e a segunda bate no
`@@unique([timeSlotId, userId])`.
`enrollInTimeSlot` traduz esse `P2002` pro mesmo `AlreadyEnrolledError`
(409) da checagem explícita, em vez de deixar virar 500.

### Turma por nível: `placeInTurma` + `promoteWaitlist`

Cada turma (`Court`) é exclusiva de um nível; a inscrição guarda o nível em
que entrou (`Enrollment.levelId`). Dentro do backend o nível circula como
`levelId` (número); só quem precisa do nome (aviso de push, mensagem de
erro) recebe o `{ id, name }`. Em `enrollment-service.ts`:

- `levelsOpenTo(regras, levelId)` (`lib/levels.ts`) lista os níveis de turma
  em que um aluno entra, em ordem de preferência: o dele e, se
  `Level.canJoinLowerLevels` (Avançado A), os mais fracos, do mais próximo
  pro mais distante. `levelsThatCanUse` é o inverso (alunos que entram numa
  turma de certo nível).
- `placeInTurma(tx, timeSlotId, side, levelId)` decide onde entra uma
  inscrição: sem nível → `AWAITING_LEVEL`; com nível → a 1ª turma com vaga
  no lado entre os níveis de `levelsOpenTo` (`orderBy id` dentro do nível),
  confirmado com o `levelId` **da turma**; senão `WAITLISTED` com o `levelId`
  **da pessoa**; sem turma em nenhum desses níveis →
  `LevelNotAvailableError` (409). Usado na inscrição e ao classificar quem
  aguardava.
- `placeInTurma` aceita `courtLevelId` (turma escolhida pelo aluno, vindo de
  `POST /time-slots/:id/enrollments` com `{ courtLevelId }` opcional,
  `selfEnrollSchema`): precisa estar em `levelsOpenTo`, só as turmas dele são
  tentadas e a espera fica no nível da turma escolhida.
- `promoteWaitlist(tx, timeSlotId, levelId, side)` sobe a espera de um
  lado, o mais antigo primeiro, enquanto houver vaga nas turmas do nível:
  primeiro quem espera no próprio nível e, só com essa fila vazia, quem
  espera num nível mais forte com `canJoinLowerLevels`. Chamado sempre que abre vaga: `deleteAndPromoteNext`
  (cancelamento/remoção), turma nova, capacidade maior, nível de turma
  vazia, turma removida. Mudar o nível de uma turma com confirmados
  responde `CourtNotEmptyError` (409).
- `demoteTurmaOverflow` (capacidade menor): os últimos a entrar na turma
  voltam pra espera do nível.
- `routeAwaitingEnrollments(tx, { userId }, level)` (`level` = `{ id, name }`): ao dar nível a alguém
  (`PUT /students/.../level`), as inscrições dele que
  aguardavam nível passam por `placeInTurma`. `routeAwaitingInTimeSlot`
  faz o mesmo pros já classificados de um horário quando ganha uma turma
  em que o nível deles entra.

Postar o rascunho (`createTimeSlotsWithEnrollees`) aplica a mesma regra em
memória, na ordem do rascunho. O front repete a regra (`aulaService.
placeInTurma`, pra prévia do rascunho e a dica de "lista de espera") —
mudou aqui, muda lá.

### Postar o rascunho: horários + quadras + inscrições numa transação

`POST /time-slots/bulk` recebe o rascunho do admin (por horário: `courts`
com o nível de cada quadra e `enrollees` na ordem da fila) e chama
`createTimeSlotsWithEnrollees`: recusa horário que já existe no dia, valida
todas as contas antes de escrever (existe, conta tem
`preferredSide`, ninguém duas vezes no mesmo horário) e cria horários,
quadras e inscrições na mesma transação — um erro desfaz
o lote inteiro, então nunca fica horário publicado pela metade. O status
(confirmado/espera) é calculado em memória, na ordem do rascunho, e o
`createdAt` de cada inscrição é escalonado em 1 ms: sem isso todas teriam
o mesmo instante e a fila FIFO da espera (que ordena por `createdAt`)
ficaria indefinida.

## Notificação: depois do commit, fora do retry, sem `await`

Promoção da lista de espera, rebaixamento pra espera (menos vagas no
horário), remoção pelo admin e exclusão de horário avisam
o aluno por push (`lib/enrollment-notifications.ts`). O aviso **nunca**
sai de dentro do `prisma.$transaction`:

- dentro da transação ela ainda pode abortar (ou ser reexecutada pelo
  `withSerializableRetry`) — avisaria alguém de uma promoção que não
  aconteceu, ou duas vezes;
- push é rede externa lenta, e segurar uma transação `Serializable` aberta
  esperando o serviço de push aumenta a chance de conflito (`P2034`).

Por isso a transação só **devolve quem foi afetado** (`promoted` — pares
`{ enrollmentId, userId }`, `demoted` no reencaixe de capacidade,
a inscrição removida, os `userId` do horário excluído — lidos antes do
`delete`) e a função exportada dispara o aviso depois que o
`withSerializableRetry` retorna:

```ts
const { timeSlot, counters, promoted } =
  await inSerializableTransaction(async tx => { ... });

void notifyWaitlistPromotion(timeSlot, promoted);
return counters;
```

As funções `notifyX` são best-effort: nunca rejeitam (erro vira log, push
não configurado é ignorado) e o chamador não espera por elas (`void`) — a
resposta HTTP da inscrição não fica presa ao serviço de push nem falha por
causa dele. O dono da inscrição (`userId`) recebe, e aula que já
terminou não gera aviso. Um caminho novo que mude status de inscrição
(promoção, remoção) deve seguir esse mesmo formato.

## Prisma: schema → migração → client

1. Edite `prisma/schema.prisma`.
2. Rode a migração **dentro do container** do backend — `DATABASE_URL` usa
   o hostname `db`, que só resolve na rede do Docker Compose, não no host:
   ```bash
   docker compose exec backend pnpm prisma:migrate
   ```
3. Isso já regenera o Prisma Client dentro do container. Se for só recarregar
   os types no editor do host (sem gerar migração), rode
   `pnpm prisma:generate` localmente.
4. Reinicie o container (`docker compose restart backend`) se o `tsx watch`
   não pegar o client novo sozinho.

### Migração `20261117120000_time_slots_levels_guests`

Converte dados, não só esquema: cada `ClassSession` vira uma `Court` com o
mesmo id dentro de um `TimeSlot` (um por dia/início), cada inscrição passa
pro horário com `courtId` = a turma antiga, e cada convidado que se
inscreveu sozinho vira um `Guest` (removido logo depois pela migration
`remove_guest_enrollments`, abaixo). Duas coisas a saber antes de rodar em
produção:

- **Apaga duplicadas:** antes a mesma conta podia estar em duas turmas do
  mesmo dia/início; agora é uma inscrição por horário. Fica uma por
  conta/horário — a que tem comprovante, depois a confirmada, depois a mais
  antiga — e as outras são apagadas (com os comprovantes delas). Não
  reencaixa a lista de espera.
- **Mantém confirmado × espera** como estava em cada turma antiga (a
  fila continua por turma); quem estava na espera só sai da quadra.
- Cada inscrição ganha `classLevel` = o nível da turma antiga (a espera
  passa a ser por nível); `Court.classLevel` é obrigatório (as turmas
  antigas sempre tiveram nível) e o enum `EnrollmentStatus` ganha
  `AWAITING_LEVEL`.

### Migração `20261212120000_remove_guest_enrollments`

Roda depois da migration acima: apaga as inscrições sem conta, inclusive o
histórico de convidados (`userId` nulo: `Guest` e `guestName` legado), dropa o CHECK `Enrollment_one_enrollee_check`,
`guestId`/`guestName` e a tabela `Guest`, e torna `userId` obrigatório. Não
reencaixa a lista de espera (sem convidados em horários futuros, não faz
diferença).

## Documentação OpenAPI

Cada rota tem um bloco `/** @openapi ... */` acima do registro
(`timeSlotRouter.get(...)`), no formato JSDoc-OpenAPI processado por
`swagger-jsdoc` (configurado em `lib/swagger.ts`, que também centraliza os
`components.schemas` reaproveitados entre rotas — `TimeSlotSummary`,
`Court`, `Level`, `AdminEnrollment`, `BulkCreateInput`, `Student`, etc.). Doc disponível em `/docs` (Swagger
UI) com o servidor rodando. Toda rota nova precisa do bloco correspondente
— é a única documentação de contrato de API que existe no projeto.

## Funcionalidade que depende de variável de ambiente: 503, não crash

Push (`lib/push-service.ts`) precisa das chaves `VAPID_*`. Sem elas o
servidor **sobe normalmente** e só as rotas que dependem disso respondem
`503` (via `PushNotConfiguredError`, tratado no controller como as outras
classes de erro). O login com Google (`lib/google-auth.ts`) segue o mesmo
padrão com `GOOGLE_CLIENT_ID` (`GoogleLoginNotConfiguredError` — como o
callback responde com redirect, ali o erro vira `?erro=configuracao` em
vez de 503). Assim um ambiente sem a configuração — um dev novo, um
preview — não quebra o resto da API. Siga o mesmo padrão para qualquer
integração externa opcional: checa a configuração uma vez no carregamento
do módulo, lança um erro próprio na hora do uso.

As rotas de job (`/api/jobs/*`, ver abaixo) seguem a mesma ideia com
`CRON_SECRET`: sem ele respondem `503` em vez de ficarem abertas.

`sendPushNotification(payload, where, options)` é o ponto único de envio:
recebe um filtro do Prisma para escolher os aparelhos (um aluno:
`{ userId }`), opções de entrega (`TTL`, `urgency`, `topic`) e já apaga as
inscrições que o serviço de push responde como expiradas (404/410). Os
avisos de inscrição usam `topic` = `enrollment-<id>` (o serviço de push
substitui uma mensagem pendente da mesma inscrição pela mais nova), TTL até
o fim da aula e `urgency: "high"`; o lembrete de comprovante, TTL de 24h.

O aviso de turmas abertas (`POST /api/time-slots/opening-notification`,
admin) é o único envio pra **todos** os aparelhos (`where` vazio) e o único
com `await` no request — é uma ação explícita do admin, que espera ver
quantos aparelhos receberam. Cada disparo grava um
`ClassOpeningNotification`; sem `force: true`, a rota responde `409` (com
`lastSentToday`) se já existe registro desde a meia-noite de Brasília. O
front consulta `GET` da mesma rota pra abrir a confirmação antes, e o 409
só cobre dois admins disparando ao mesmo tempo (sem lock: no pior caso,
dois avisos saem juntos).

Duas proteções na inscrição do aparelho (`POST /push/subscribe`):

- **Allowlist de endpoint (anti-SSRF):** o servidor faz POST no
  `endpoint` a cada envio, então `subscribeSchema` só aceita `https:` (sem
  porta) nos hosts dos serviços de push dos navegadores (FCM, Apple,
  Mozilla, WNS). Um host novo de navegador entra nessa lista.
- **Sem sequestro de aparelho:** `saveSubscription` só reatribui um
  endpoint já gravado a outro usuário se `p256dh`/`auth` baterem — `auth`
  é um segredo que só o navegador inscrito tem. Chaves diferentes no mesmo
  endpoint → `PushSubscriptionConflictError` (409), sem mexer no registro;
  o front então desfaz a inscrição local e cria uma nova.

## Jobs: rota idempotente chamada de fora, não agendador interno

Tarefa periódica (hoje só o lembrete de comprovante) é uma **rota** —
`POST /api/jobs/receipt-reminders` e `POST /api/jobs/retention` (retenção:
comprovantes com mais de `RECEIPT_RETENTION_DAYS` dias e sessões vencidas;
diário basta) — chamadas por um cron externo
(cron-job.org em produção), não um `setInterval`/`node-cron` no processo.
O backend pode dormir/reiniciar/ter várias instâncias e o horário do
disparo fica configurado num lugar visível, fora do código.

- **Autenticação por segredo, não por sessão:** `requireCronSecret`
  compara `Authorization: Bearer <token>` com `CRON_SECRET` em tempo
  constante (`timingSafeEqual` sobre o SHA-256 dos dois, que iguala o
  tamanho). Sem `CRON_SECRET` → `503`; segredo errado → `401`.
- **Idempotente por marcação no banco:** cada inscrição lembrada recebe
  `receiptReminderSentAt`. O job "reserva" a inscrição com um
  `updateMany` condicionado a `receiptReminderSentAt: null` **antes** de
  enviar o push e só envia se `count === 1` — duas execuções sobrepostas
  (cron atrasado + intervalo local, retry do cron) nunca avisam o mesmo
  aluno duas vezes. Rodar a rota de novo é sempre seguro. Se o envio
  falhar por erro transitório sem alcançar nenhum aparelho (serviço de
  push fora, erro de rede), a marcação é desfeita pra próxima execução
  tentar de novo; aparelho expirado (404/410) ou nenhum aparelho não
  desfaz.
- **Janela limitada:** só entram aulas que terminaram nas últimas 24h
  (`REMINDER_WINDOW_HOURS`), pra uma primeira execução (ou o job voltando
  depois de dias desligado) não cobrar aulas antigas.
- **Fuso:** o fim da aula é `computeClassSessionEnd` (`date` meia-noite
  UTC + `endTime` em Brasília, ver `class-session-lock.ts`) — nunca
  comparar `endTime` com a hora UTC do servidor.
- **Intervalo local opcional:** `startReceiptReminderInterval` (chamado no
  `app.listen`) roda a **mesma** função da rota a cada
  `RECEIPT_REMINDER_INTERVAL_MS`, só se a variável estiver definida — pra
  testar em dev sem cron externo.

Um job novo (ex: lembrete de trava de lista) segue o mesmo formato: função
em `lib/` com marcação idempotente própria, rota em `job.routes.ts` atrás de
`requireCronSecret`, e um novo horário no cron externo.

### Migração `20261214120000_guest_accounts`

Adiciona `User.isGuest` (convidado: conta sem credencial, criada só pelo
admin, ver "Convidado" no `DOMAIN_RULES.md`). Troca o CHECK
`User_login_method_check` pra também aceitar `isGuest` e cria
`User_guest_no_credentials_check` (convidado nunca tem `googleId`, e-mail,
celular ou senha). Convidados criados à mão antes dela, com um `googleId`
`guest-...` fictício, viram convidados de verdade (`googleId` nulo).
`POST /api/students/guest` (admin) cria; o lembrete de cobrança
(`receipt-reminders.ts`) ignora quem é `isGuest`. Teste:
`src/scripts/test-guest.ts`.

### Níveis: tabela `Level` e como a API fala deles

Migration `20261217120000_levels_table`. Os níveis eram texto solto
(`User.level`, `Court.classLevel`, `Enrollment.classLevel`); agora são a
tabela `Level` (`name` único, `position` único = ordem do mais fraco pro
mais forte, `active`) e as três colunas viraram FK: `User.levelId`
(opcional), `Court.levelId` (obrigatório), `Enrollment.levelId` (opcional,
nulo em `AWAITING_LEVEL`), todas `onDelete: Restrict` — nível com histórico
não se apaga, se aposenta (`active = false`). A migration cria os quatro
níveis, converte o texto pelo nome (o antigo "Avançado" vira "Avançado A") e
**falha** se achar texto sem nível correspondente, em vez de virar "sem
nível" em silêncio.

Por que tabela e não enum do Postgres: renomear/reordenar/remover valor de
enum é migration; com tabela, dividir um nível (como foi o Avançado) é um
`INSERT` mais remanejar alunos.

Contrato da API (`{ id, name }`, `lib/levels.ts`):

- **Saída**: sempre o objeto `{ id, name }` — `Court.classLevel`,
  `CourtLineup.classLevel`, `Enrollment.classLevel` (o da turma em que a
  inscrição entrou, `null` aguardando nível), `level` do aluno/perfil/
  inscrição do admin (o atual da pessoa, `null` sem nível). O nome das
  chaves não mudou, só o tipo (de string pra objeto).
- **Entrada**: só o id — `levelId` em `POST /time-slots/bulk` (por turma),
  `POST /time-slots/:id/courts`, `PATCH /courts/:id`, `POST /students/guest`
  e `PUT /students/users/:id/level` (`levelId: null` limpa o nível).
- **Id inexistente ou de nível aposentado** → `LevelNotFoundError`
  (`requireActiveLevel`), que vira `400`.
- **`GET /api/levels`** (público): os níveis ativos por `position`. É a
  única fonte da lista: o front não tem mais a lista fixa.
- O perfil (`toUserProfile`) é assíncrono só pra buscar o `{ id, name }` do
  `levelId` da conta.

Não há CHECK ligando `status`, `courtId` e `levelId` da inscrição
(`AWAITING_LEVEL` sem os dois, `WAITLISTED` só com nível, `CONFIRMED` com
os dois): `courtId` é `onDelete: SetNull` e `deleteCourt` mexe nas
inscrições antes de apagar a turma, então a regra fica no serviço.

### Migração `20261216120000_profile_photo`

Adiciona `User.photoUploaded` (foto enviada pelo usuário em
`PUT /api/users/me/photo`, guardada no bucket dos comprovantes na pasta
`avatars/`). Com ele `true`, `upsertUserFromGoogle` não sobrescreve
`photoUrl`. A exclusão de conta apaga o arquivo. Teste:
`src/scripts/test-profile.ts`.
