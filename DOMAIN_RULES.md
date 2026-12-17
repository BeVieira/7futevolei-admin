# Regras de domínio

Este documento descreve **como o produto se comporta**, independente de
onde/como está implementado. Para a organização do código em si, veja
`apps/backend/ARCHITECTURE.md` e `apps/frontend/ARCHITECTURE.md`.

## Modelo

- **`TimeSlot`** (horário): uma data, um horário (`startTime`/`endTime`,
  sempre 1h de duração) e opcionalmente um horário de trava (`lockAt`). **É
  no horário que o aluno se inscreve** — ver "Turmas e inscrição". Um
  horário por dia/início.
- **`Level`** (nível): Iniciante, Intermediário, Avançado A, Avançado B...
  É uma tabela (nome, ordem do mais fraco pro mais forte e se está ativo),
  não um texto solto: turma, inscrição e usuário apontam pra ela. Ver
  "Níveis".
- **`Court`** (turma/quadra): uma turma de um horário, **exclusiva de um
  nível** e com uma capacidade (padrão 8, metade por lado, editável). A
  vaga e a fila são da turma.
- **`User`** (conta): criada no primeiro login com Google ou no cadastro por
  celular + senha — nome, papel (`STUDENT` ou `ADMIN`), o **nível** dado pelo
  admin e, conforme o caso, e-mail/foto do Google ou celular. Ver
  "Autenticação e identificação" e "Níveis".
- **`Enrollment`** (inscrição): num horário, sempre de um **usuário**
  (`userId`, não nulo) — não existe inscrição sem conta (o convidado também
  é uma conta, ver "Convidado"). Mais um lado da
  quadra (`LEFT`/`RIGHT`), um status (`CONFIRMED` numa turma, `WAITLISTED` na
  espera de um nível, ou `AWAITING_LEVEL` sem nível ainda), o nível da turma
  em que entrou (`levelId`) e a turma (`courtId`, só confirmado). Um
  usuário tem no máximo uma inscrição por horário (uma segunda tentativa
  responde `409`).

## Autenticação e identificação

**Login com Google** (aluno e admin; não existe seed de admin) **ou, só
para aluno, com celular e senha** (ver "Conta por celular + senha" abaixo).
O botão "Fazer login com o Google"
leva a página ao Google, que devolve o login ao backend
(`POST /api/auth/google/callback`); o backend valida o token contra
`GOOGLE_CLIENT_ID` (só aceita e-mail verificado), confere que o login foi
pedido **por aquele mesmo navegador** (uma tentativa de uso único que vale
10 minutos — fora disso, "A tentativa de login expirou, tente de novo") e
faz upsert do `User` pelo id da conta Google:

- **Primeiro login** cria a conta com nome, e-mail e foto do Google.
- **O e-mail não fica em texto no banco**: só um hash (pra comparar) e
  uma cópia criptografada (pra mostrar no perfil do próprio usuário). A
  busca do admin não mostra e-mail e acha por pedaço do nome ou pelo
  e-mail **completo**, nunca por pedaço do e-mail.
- **Logins seguintes** atualizam e-mail e foto (a foto é a URL do Google,
  não guardamos arquivo), mas **não** o nome — o nome é editável pelo
  próprio usuário e o que ele escolheu prevalece.
- **Papel recalculado a cada login e a cada renovação de sessão:**
  `ADMIN` se o e-mail está em `ADMIN_EMAILS` (env do backend, lista
  separada por vírgula, sem diferenciar maiúsculas), senão `STUDENT`.
  Tirar um e-mail da lista rebaixa a conta na próxima renovação — em até
  5 minutos, o tempo de vida do access token em uso —, sem precisar que a
  pessoa saia e entre de novo. Toda mudança de papel fica no log do
  backend.
- **E-mail já usado por outra conta Google:** se uma conta Google nova
  chega com um e-mail que já pertence a outro usuário cadastrado, o login
  é recusado (`409`, "Este e-mail já está vinculado a outra conta
  Google") — não se mescla nem se sobrescreve conta.

**Conta por celular + senha (alternativa ao Google, só aluno):**

- **Cadastro** (`POST /api/auth/register`): nome, celular com DDD (é o
  identificador da conta), lado preferido, senha (8 a 128 caracteres, sem
  regra de composição) e aceite do aviso de privacidade. Guardamos a data e a
  versão do aviso aceito. Celular já cadastrado responde `409`.
- **Sem e-mail e sempre aluno:** conta por celular nunca é admin (admin entra
  pelo Google, via `ADMIN_EMAILS`). Não há menores nem inscrição feita pelo
  admin para quem não tem conta.
- **O celular não fica em texto no banco:** hash (login) e cópia
  criptografada (só mostrada mascarada, `(11) 9****-5678`). A senha é
  guardada com scrypt e salt único por senha. Nada disso vai pro log.
- **Login** (`POST /api/auth/login-phone`): celular inexistente e senha errada
  dão a mesma resposta (`401`). 5 senhas erradas seguidas bloqueiam a conta
  por 15 minutos (`429`); acertar zera a contagem.
- **Esqueci a senha:** na v1 o aluno fala com a organização, e o admin
  redefine (`POST /api/users/:id/reset-password`): gera uma senha provisória
  mostrada uma única vez, derruba todas as sessões do aluno e marca
  `mustChangePassword` (o front obriga a trocar; o backend não bloqueia as
  outras rotas por isso). Só vale para conta com senha.
- **Trocar a senha** (`POST /api/auth/change-password`) exige a senha atual e
  derruba as sessões dos outros aparelhos.
- O admin busca aluno por pedaço do nome, e-mail inteiro ou **celular
  inteiro**; o resultado mostra o celular mascarado.

**O que exige login:**

- **Público (sem login):** ver datas, turmas, vagas, nomes dos inscritos e
  a lista de espera — só os nomes: a visão pública não mostra
  comprovantes. **Inscrever-se exige conta:** "Entrar para participar" leva
  ao login (que oferece criar conta com o celular) e volta pra mesma turma.
- **Qualquer usuário logado:** se inscrever, cancelar a própria inscrição,
  ver "minhas aulas" e enviar comprovante — sempre **da própria conta**: a
  identidade vem da sessão, nunca de um nome digitado. Comprovante só é
  aceito para inscrição do próprio usuário (de outro responde `404`). Sem sessão, essas rotas respondem `401`. "Minhas aulas"
  e o perfil mandam pro login e voltam pra mesma tela depois; as telas do
  admin, logado como aluno, voltam pra tela inicial.
- **Só admin:** criar/editar/excluir horário e turma, remover inscrição,
  inscrever alguém (um usuário cadastrado, escolhido por busca de nome,
  e-mail ou celular completos), cadastrar um convidado, dar o nível de cada
  aluno, ver os comprovantes e o nível nos horários, e aprovar/negar
  comprovante. Quem não tem conta e não é convidado não é inscrito: precisa
  se cadastrar. Sem sessão `401`; com sessão de aluno `403`.

**Convidado:** a inscrição só com nome, sem conta, foi removida — a migration
`remove_guest_enrollments` apagou as que existiam e tornou
`Enrollment.userId` obrigatório (o histórico foi apagado junto, decisão da
organização, e a tabela `Guest` também). O que existe hoje é outra coisa:
o **convidado** é quem tem acordo com o CT (como um investidor ou
patrocinador) e participa de vez em quando **sem usar o sistema**.

- É uma conta (`User.isGuest`) criada **só pelo admin**, no formulário de
  inscrever aluno ("Cadastrar convidado", quando a busca não acha ou acha
  um homônimo): apelido (o `name`, nada de nome completo ou documento), lado
  e nível opcional. Persiste: aparece na busca e na aba Alunos, e o admin
  reaproveita nas semanas seguintes.
- **Nunca tem credencial** (CHECK no banco): sem Google, e-mail, celular ou
  senha. Não loga, não tem sessão nem aparelho, então não recebe aviso de
  turma aberta, de lista de espera ou de cobrança. Cadastro, exclusão de
  conta e política de privacidade não se aplicam a ele.
- **Entra nas turmas como qualquer aluno**: lado, nível (sem nível fica
  "aguardando nível"), fila FIFO e lista de espera valem igual.
- **Fora da cobrança**: não paga pelo app, então não entra no lembrete de
  comprovante nem na lista de comprovantes do admin.
- v1 só **cria**. Editar apelido, apagar ou transformar em conta de verdade
  não existe ainda (por ora, por SQL). Dois convidados com o mesmo apelido são
  aceitos.

**Nome exibido = `User.name` atual** (join, não cópia): trocar o nome no
perfil muda o nome em todas as listas, inclusive em aulas passadas. O nível
aparece **só na visão do admin**.


### Perfil

Todo usuário logado tem uma página de perfil (`/perfil`, aberta pela foto
no cabeçalho) com a foto, o **nome editável** (1 a 100
caracteres, espaços nas pontas removidos), o e-mail (só leitura — vem do
Google), o **nível** (só leitura — dado pelo admin, ou "ainda não
classificado"), as notificações do aparelho e o botão de sair. O nome escolhido
ali nunca é sobrescrito pelo Google nos logins seguintes; a foto do Google,
sim, a não ser que o usuário tenha enviado a dele.

**Foto de perfil enviada:** "Trocar foto" (JPG, PNG ou WebP, até 2 MB; a tela
reduz pra 512 px antes de enviar) vale pra qualquer conta e **prevalece sobre
a foto do Google**, que deixa de ser atualizada nos logins. "Remover foto"
volta pra inicial do nome, e a foto do Google volta no próximo login. O
arquivo fica no mesmo bucket dos comprovantes, na pasta `avatars/` (link
público com nome aleatório), e é apagado quando a foto é trocada ou removida e
quando a conta é excluída. Convidado não tem foto.

Todo campo de senha (login, cadastro, trocar senha e confirmar exclusão) tem
um botão com ícone de olho pra ver o que se digita.

### Sessão

**Uma sessão por aparelho/navegador** — logar no celular não derruba o
computador, e o Safari e o app instalado no iPhone (que não compartilham
cookies) ficam logados ao mesmo tempo. Login devolve dois JWTs em cookies
`httpOnly` — access token (5 minutos) e refresh token. O backend guarda,
por sessão, o identificador vigente de cada token, então toda rota
protegida confere que o access token ainda é o da sessão — sair revoga de
fato, não é só limpar cookie no navegador.

- **Renovação automática:** quando o access token expira, o front chama
  `POST /api/auth/refresh` e recebe um par novo sem pedir login de novo.
  Cada renovação troca o par daquela sessão (o par anterior deixa de
  valer) e estende a validade do refresh. Duas renovações quase
  simultâneas da mesma sessão (duas abas, ou o app do iPhone voltando do
  segundo plano no meio de uma renovação) não derrubam a sessão: por 10
  segundos o refresh anterior ainda é aceito. Um refresh já trocado
  apresentado depois disso é tratado como token copiado: a sessão daquele
  aparelho é encerrada (a pessoa entra de novo).
- **O login só conclui no navegador que o pediu.** Se o Google devolver o
  login num navegador diferente (com outros cookies), ele é recusado como
  tentativa expirada — não existe "concluir o login em outro aparelho".
- **Validade do refresh por papel:** aluno **90 dias**, admin **30 dias**
  — contados da última renovação. Quem abre o app pelo menos uma vez
  nesse prazo nunca precisa logar de novo; o prazo menor do admin limita
  um aparelho esquecido logado com acesso administrativo.
- **Sair** encerra só a sessão daquele aparelho/navegador; as dos outros
  aparelhos continuam. Antes de encerrar, o app desativa as notificações
  push daquele aparelho (sem bloquear a saída se isso falhar).

Verificação/aprovação de comprovante continua sendo feita por uma pessoa
(não é verificação automática de pagamento).

## Níveis

Os níveis ficam na tabela `Level`, na ordem do mais fraco pro mais forte:
hoje `Iniciante`, `Intermediário`, `Avançado A` e `Avançado B`. Acrescentar,
renomear ou reordenar um nível é mexer numa linha dessa tabela, sem mudar
código: o app lê a lista de `GET /api/levels` (telas e seletores) e nunca
compara nível pelo nome, só pelo `id`. Um nível aposentado (`active =
false`) deixa de poder ser dado a aluno ou usado em turma nova, mas as
turmas e inscrições antigas continuam apontando pra ele (e um nível com
histórico não pode ser apagado).

**Avançado A e Avançado B** são dois níveis distintos: a turma é exclusiva
de um deles e o aluno do B não entra na turma do A (nem o contrário, salvo a
exceção abaixo). A migration `levels_table` passou tudo que era "Avançado"
(turmas, inscrições e alunos) pra "Avançado A"; o admin move pro B quem for.

**Avançado A entra em turma de nível mais fraco.** Ele não atrapalha quem é
de baixo, então além da turma do Avançado A ele entra nas de Iniciante,
Intermediário e Avançado B. Vale pra qualquer nível com a marca
`canJoinLowerLevels` na tabela `Level` (só o Avançado A hoje; ligar ou
desligar é um UPDATE na linha). A marca vale pros níveis de `position`
menor; o Intermediário, por exemplo, continua só na turma dele. Ver a ordem
de preferência em "Turmas e inscrição". **Quando é o admin quem inscreve**,
a pessoa entra na turma do próprio nível, ou na fila dela se estiver cheia,
nunca na primeira turma de baixo com vaga. Na inscrição avulsa o admin vê o
mesmo seletor deslizante do aluno e pode escolher outra turma em que o nível
entra; no rascunho do dia é sempre a do próprio nível. O aluno que se
inscreve sozinho escolhe a turma pelo seletor.

Todo aluno tem um nível **dado pelo admin**, ou ainda não tem ("sem nível"). O nível fica na conta: o
admin classifica **uma vez** e vale pras próximas aulas. O aluno vê o
próprio nível no perfil.

- **Onde o admin classifica:**
  - na aba **"Alunos"** — as contas numa lista só, com chips de filtro e
    contagem ("Sem nível", cada nível, "Todos") e busca por nome.
    Abre em "Sem nível", com quem se inscreveu mais recentemente primeiro.
    Cada linha tem os três níveis em botões; **um toque salva**. Tocar no
    nível já marcado volta pra "sem nível". Quem acabou de ser classificado
    continua na lista atual até trocar de filtro/busca, pra conferir e
    corrigir um toque errado;
  - no **card do horário**, na seção **"Aguardando nível"** (ver abaixo).
- **Onde o admin vê:** o nível de cada pessoa fica na aba "Alunos". Nos
  horários, no rascunho e na busca de inscrever não há etiqueta de nível.
- **Mudar o nível de alguém** só vale pras **próximas** inscrições: quem já
  está numa turma ou na espera continua onde está.

## Turmas e inscrição

Cada horário tem uma ou mais **turmas** (quadras), e **cada turma é
exclusiva de um nível**, definido pelo admin ao criar o horário. Só entra
numa turma quem é daquele nível — não existe exceção manual — mais a regra
do nível com `canJoinLowerLevels` (Avançado A), que também entra nas turmas
de nível mais fraco (ver "Níveis").

O aluno se inscreve no **horário** (não escolhe turma). O sistema decide:

- **Com nível:** entra na **1ª turma do nível dele** (pela ordem das
  turmas) **com vaga no lado dele**; enche a 1ª antes de ir pra 2ª. Sem
  vaga em nenhuma turma do nível, vai pra **lista de espera daquele
  nível**. Se o horário **não tem turma do nível dele**, a inscrição é
  recusada (`409`, "Não há turma do seu nível neste horário") — logado, o
  card já mostra isso no lugar do botão. Vale igual pro admin inscrevendo.
- **Avançado A:** tenta primeiro a turma do próprio nível; sem vaga (ou sem
  turma) nela, as de nível mais fraco, da mais próxima pra mais distante
  (Avançado B, Intermediário, Iniciante), sempre a 1ª com vaga no lado. Sem
  vaga em nenhuma, vai pra **lista de espera do Avançado A**. Quem entra
  numa turma de baixo conta como inscrito daquele nível (é o nível da
  turma que vale na inscrição). Quando abre vaga numa turma de baixo, sobe
  **primeiro a espera daquele nível** (Iniciante, por exemplo) e, só se ela
  estiver vazia, o Avançado A mais antigo da espera. A recusa `409` só
  acontece se o horário não tem turma de nenhum dos níveis que ele usa.
  Quem entrou primeiro fica: um Iniciante que chega depois de um Avançado A
  ter pego a última vaga vai pra espera.
- **Escolha da turma (aluno com `canJoinLowerLevels`):** no card do horário,
  acima do botão de participar, um seletor deslizante mostra as turmas do
  horário em que o nível dele entra (só aparece com mais de uma). Já vem
  marcada a turma que o sistema escolheria (a 1ª com vaga, do próprio nível
  pra baixo). A turma marcada é a única tentada: sem vaga nela, a espera é a
  **fila daquela turma** (não a do Avançado A), e a vaga é dele quando abrir
  lá. O app manda `courtLevelId` na inscrição; escolher turma fora das que
  o nível dele usa responde `409`. Sem `courtLevelId` vale a preferência
  automática. O admin inscrevendo não escolhe (usa a automática).
- **Sem nível:** a inscrição fica **"aguardando nível"** — não ocupa vaga
  e não está na espera de nenhuma turma. O admin vê a pessoa no card do
  horário, em "Aguardando nível", e dá o nível com um toque: a partir daí
  ela fica classificada, e **todas** as inscrições dela que aguardavam
  nível entram na turma do nível (ou na espera dela), como se tivessem
  acabado de se inscrever — na posição da fila da hora em que se
  inscreveram. Se o horário não tem turma desse nível, continua
  aguardando; se o admin criar uma turma desse nível depois, entra nela.
- **O nível da inscrição é o da hora em que ela entrou na turma/espera**:
  mudar o nível da pessoa depois não mexe nela.

Ex.: turmas Intermediário e Avançado (4 vagas por lado cada) e 9
Intermediários da direita → 4 na turma Intermediário, 5 na espera do
Intermediário; a turma Avançado fica livre pros Avançados.

**O que o aluno vê** (sempre pelo nível — "quadra" e o número da quadra são
só do admin):

- O card público do horário mostra **as turmas, ordenadas por nível**
  (do mais fraco pro mais forte), cada uma com o nível em destaque, os nomes de
  cada lado e quantos esperam vaga naquele nível. Turmas não são numeradas:
  duas do mesmo nível levam o mesmo nome. A turma do aluno
  logado vem destacada ("Sua turma"). Embaixo, quem aguarda nível. O modal
  "na espera" lista a fila de cada nível, na ordem.
- Inscrito: "Sua turma: Intermediário"; na espera: "você está na lista de
  espera da turma Intermediário"; sem nível: "aguardando o professor
  definir seu nível". "Comprovantes" (Minhas aulas) mostra o mesmo.
- No computador, o card aberto cresce até caber as turmas lado a lado (no
  mínimo o tamanho de um card normal, no máximo a largura da tela); no
  celular, uma embaixo da outra.
- É público como o resto da lista — só nomes e o nível da turma; o nível
  de cada aluno continua só na visão do admin.

**No admin** ("Turmas do dia"), cada horário é um divisor que abre e fecha;
dentro dele, nesta ordem: **"Inscrever aluno"** (primeiro — a inscrição é
no horário e o sistema escolhe a turma pelo nível), com "Excluir horário"
ao lado; "Aguardando nível", com os botões de nível; um
**card por turma** (nível, vagas, quem está nela e remover — o primeiro
card de cada nível mostra também a lista de espera daquele nível); e, por
último, **"+ Turma"**. Cada card de turma tem **"Editar · Remover"** no
topo; o "Editar" muda o **nível** (só com a turma vazia de confirmados —
quem está nela é do nível antigo), as **vagas** e o **horário de trava da
lista** — este é do horário, então vale pra todas as turmas dele.

No formulário "Criar turmas", "+ Adicionar horário" já sugere o início no
fim do horário anterior (06:00 → 07:00 → 08:00...); o mesmo vale pra
"+ Adicionar horário" no rascunho.

## Criar turmas: rascunho e postagem

Criar os horários de um dia tem duas etapas:

1. **Gerar rascunho** ("Criar turmas", na tela do admin): o admin escolhe
   a data, a trava de lista (opcional) e os horários com a quantidade de
   turmas e o nível de cada uma (padrão: uma turma de cada nível, na ordem
   dos níveis). Isso **não grava nada no banco** — vira um rascunho guardado
   só no navegador do admin. Nenhum aluno vê esses horários.
2. **No rascunho** (fim da página), cada horário é um card: o admin
   acrescenta/remove turmas (de 1 a 8), muda o nível de cada uma, remove o
   horário inteiro, acrescenta um horário novo e inscreve contas
   cadastradas, ou remove inscritos. A previsão mostra, pela ordem em que o admin
   inscreveu, quem fica em cada turma, quem vai pra espera e quem aguarda
   nível (mesma regra de "Turmas e inscrição"). Quem tem nível e não tem
   turma do nível no horário aparece em vermelho, e "Postar turmas" fica
   desabilitado até resolver (trocar o nível de uma turma, acrescentar uma,
   ou remover a pessoa).
3. **Postar turmas** publica tudo de uma vez: horários, turmas e
   inscrições prévias, **atomicamente** — se qualquer coisa for inválida
   (horário que já existe nesse dia, aluno que ainda não escolheu o lado no
   perfil, pessoa com nível sem turma do nível, a mesma pessoa duas vezes
   num horário, conta inexistente), nada é publicado e o
   rascunho continua lá pra corrigir. Ao postar, a ordem do rascunho vira
   a ordem de inscrição (`createdAt`), então quem foi inscrito primeiro
   entra primeiro na turma e fica na frente da fila de espera. O lado e o
   nível da conta são os do perfil **no momento de postar**.

Regras do rascunho:

- **Rascunho antigo** é convertido ao abrir: inscritos por turma viram a
  fila do horário, e turma sem nível vira Iniciante.
- **Um rascunho por vez**, por navegador. Com um rascunho aberto, "Gerar
  rascunho" fica bloqueado até postar ou descartar.
- Sobrevive a recarregar a página (fica no `localStorage`), mas não é
  compartilhado: outro admin, ou o mesmo admin em outro aparelho, não vê.
  Em modo privado/storage bloqueado, vale só enquanto a tela estiver aberta.
- "Descartar rascunho" (com confirmação) apaga tudo sem publicar.
- Inscrição prévia não manda notificação (como qualquer inscrição feita
  pelo admin), e a capacidade de cada turma é a padrão (8) — editável
  depois de postada.

## Vagas por lado

A capacidade de cada turma é dividida ao meio entre os dois lados:
`vagasPorLado = Math.floor(capacidadeDaTurma / 2)`. Os lados enchem (e
entram em lista de espera) **independentemente** — uma turma com o lado
esquerdo cheio e espera só do direito é um estado normal. O total do
horário (soma das turmas) é o que aparece como "x/y vagas".

O lado é um dado do **usuário**, não de cada inscrição: o usuário escolhe uma
vez no /perfil (`User.preferredSide`) e toda inscrição dele — feita por ele
ou pelo admin — entra nesse lado. Quem ainda não escolheu não pode ser
inscrito (`409`): o login e o "Quero participar" (logado) mandam para o
/perfil primeiro. O lado pode ser trocado no perfil (para quem marcou errado), mas
não volta a ficar vazio, e a troca vale só para as próximas inscrições — as
já feitas continuam no lado em que foram feitas.

## Promoção da lista de espera (FIFO por nível)

Quando abre vaga numa turma — cancelamento do aluno, remoção pelo admin,
turma nova ou capacidade maior — sobe automaticamente o **mais antigo da
espera daquele nível e daquele lado** (`createdAt` mais antigo primeiro),
pra 1ª turma do nível com vaga. Nunca cruza pra outro lado nem pra outro
nível.

## Mudar as turmas de um horário já postado

Tudo acontece atomicamente, junto com a mudança — não é uma ação separada
que o admin precisa disparar:

- **Turma nova** → sobe a espera daquele nível, e entra quem aguardava
  turma desse nível (já classificado).
- **Capacidade maior** → sobe a espera do nível, um por vaga aberta.
- **Capacidade menor** → os **últimos a entrar naquela turma** (não os
  primeiros), no lado que estourou, voltam pra espera do nível — na frente
  de quem se inscreveu depois deles.
- **Turma removida** (a última não sai; pra tirar tudo, exclua o horário)
  → quem estava nela vai pra espera do nível, e a espera é reprocessada:
  quem couber nas outras turmas do nível sobe (o mais antigo primeiro).
- **Nível da turma** → só com a turma vazia de confirmados (`409` senão);
  ela passa a receber a espera do nível novo.

## Trancar a lista (`lockAt`)

O admin pode definir um horário de corte por horário (o mesmo se aplica a
todos os horários de um rascunho — ver "Criar turmas: rascunho e
postagem"; depois de postado, é editável em "Trava da lista" no card).
Depois desse horário:

- **O aluno que já está inscrito não
  consegue mais cancelar a própria vaga.** A tentativa de auto-cancelamento é rejeitada (API responde
  `409`); a inscrição continua exatamente como estava.
- **O admin continua podendo remover qualquer inscrição** e inscrever
  alguém (um usuário cadastrado), turma trancada ou não — a trava só vale pro
  auto-cancelamento do aluno. Remover um confirmado promove o próximo da
  fila daquele lado, como qualquer outra vaga liberada.
- **Novas inscrições continuam funcionando normalmente** mesmo depois de
  trancada, incluindo cair em lista de espera — a trava só afeta
  cancelamento, não inscrição.
- Quem se inscreve numa turma **já trancada** vê um aviso explícito antes
  de confirmar: a partir daquele momento não vai poder cancelar e se
  compromete a participar, mediante pagamento, mesmo em caso de ausência
  — e precisa marcar uma confirmação explícita para prosseguir.
- `lockAt` é opcional. Sem ele, a turma nunca tranca — cancelamento sempre
  disponível.

### Fuso horário do `lockAt`

O horário que o admin digita (ex. "22:00") é **hora local do Brasil**
(America/Sao_Paulo, UTC-3 o ano todo — o país não observa horário de
verão desde 2019). Interno, a data da turma é guardada como meia-noite UTC
e o backend soma 3h ao horário digitado antes de comparar com o instante
atual, para alinhar corretamente com o horário real de Brasília. Sem esse
ajuste, "22:00" trancaria a lista 3h mais cedo do que o admin escolheu —
foi exatamente o bug corrigido nesta sessão. Se o servidor um dia rodar
fora do Brasil ou o app expandir para outro fuso, esse deslocamento fixo
(`BRAZIL_UTC_OFFSET_HOURS` em `apps/backend/src/lib/class-session-lock.ts`)
precisa virar configurável.

## Notificações (push)

Notificação push no aparelho (Web Push; no iPhone, só com o app adicionado
à tela de início). Cada aparelho ativa as notificações **para a conta
logada** nele — a sessão identifica o dono, não um nome digitado. Um
aparelho pertence a uma conta por vez: outra pessoa logando nele assume as
notificações; sair da conta (logout) desativa as notificações daquele
aparelho. Uma conta pode ter vários aparelhos, e todos recebem.

**Quem recebe:** o dono de cada inscrição (`userId`).

**Quando:**

- **Saiu da lista de espera → confirmado** (por cancelamento de outro
  aluno, remoção pelo admin ou aumento de capacidade): avisa quem foi
  promovido. Abre "Minhas aulas".
- **Voltou de confirmado para a lista de espera** (o admin reduziu as
  vagas do horário e ele estava entre os últimos confirmados a entrar):
  avisa quem foi rebaixado. Abre "Minhas aulas".
- **Admin removeu a inscrição:** avisa o aluno removido (confirmado ou na
  espera). Abre o início.
- **Admin excluiu o horário:** avisa todos os inscritos dele (confirmados
  e na espera). Abre o início.
- **Sua turma está definida:** a inscrição aguardava nível e o admin deu o
  nível — "Na aula de qui, 17/11, às 07:00 sua turma é Intermediário."
  (só quando entrou direto na turma; se foi pra espera, nada — avisa quando
  sair dela). Abre "Minhas aulas".
- **Lembrete de cobrança:** a aula terminou e o comprovante não foi
  enviado — avisa cada inscrito **confirmado** sem comprovante (ver
  abaixo). Abre "Minhas aulas".
- **Turmas abertas:** disparado à mão pelo admin (ver abaixo) — avisa
  **todos** os aparelhos com notificação ativa. Abre o início.

Esses avisos (todos menos o lembrete e as turmas abertas) saem na hora da mudança e só se a aula ainda não
terminou (mexer num horário antigo não avisa ninguém). O texto sempre traz
o dia (dd/mm) e o horário da aula (o nível só no aviso de turma definida:
a inscrição é no horário). Falha no envio nunca desfaz a
inscrição/remoção — o aviso é "melhor esforço".

### Lembrete de cobrança

- **No máximo uma vez por inscrição**, depois do horário de término da
  aula (horário de Brasília). Enviar o comprovante antes do lembrete
  cancela o lembrete.
- Só aulas que terminaram **nas últimas 24h**: nunca chega cobrança de
  aula antiga (ex: quem ativa as notificações hoje não recebe lembrete de
  aulas de semanas atrás).
- A inscrição é dada como lembrada **mesmo se o aluno não tiver nenhum
  aparelho com notificação ativa** naquele momento — o lembrete é do fim
  da aula, não fica guardado pra quando ele ativar. Se o envio falhar por
  instabilidade do serviço de push, o lembrete é tentado de novo no
  próximo disparo (ainda dentro das 24h).
- **Produção:** um cron externo (cron-job.org) chama
  `POST /api/jobs/receipt-reminders` às **7:30, 8:30, 9:30 e 10:30**
  (America/Sao_Paulo) — as aulas são das 7h às 10h, então cada disparo
  pega as aulas que acabaram de terminar. Uma aula que termine depois do
  último disparo do dia é lembrada no das 7:30 seguinte (ainda dentro das
  24h). Chamar a rota de novo nunca repete aviso.
- **Dev local:** o próprio backend roda a mesma checagem a cada
  `RECEIPT_REMINDER_INTERVAL_MS`, se definido (desligado por padrão).

### Aviso de turmas abertas

- Botão **"Notificar alunos"** ao lado de "Turmas do dia", na tela do
  admin: anuncia as turmas da data selecionada ("As inscrições para as
  aulas de qui, 17/10 estão abertas"). Desabilitado se a data não tem
  turma; a API também recusa dia em que todas as turmas já terminaram.
- **Anti-spam:** se já houve um aviso **hoje** (horário de Brasília, de
  qualquer data anunciada), o botão abre um modal mostrando a hora e a
  data do último aviso e só envia de novo com "Notificar novamente". Cada
  disparo fica registrado (`ClassOpeningNotification`).
- Vai pra todo aparelho com push ativo (não depende de inscrição). Fica
  guardado até 12h se o celular estiver offline; dois avisos pendentes no
  mesmo aparelho viram um só (o mais recente).

### Como o aluno ativa

- No **perfil** (`/perfil`), card de notificações: ativar/desativar neste
  aparelho.
- **Convite** logo depois de se inscrever numa aula ("Quer ser avisado se
  sair da lista de espera ou na hora de enviar o comprovante?"), dentro do
  card da aula. Dispensável; não volta neste aparelho depois de dispensado
  ou ativado, e não aparece se o aparelho não suporta, bloqueou ou já
  ativou. No iPhone sem o app instalado, mostra como instalar.

## Instalar o app

O convite "crie sua conta e instale o app" que aparecia depois da
auto-inscrição de convidado saiu junto com o convidado antigo (ver "Convidado"). Hoje o jeito de
instalar o app está no aviso de notificações (iPhone) e no código
`installService`; um convite novo de instalação (por exemplo depois do
cadastro) ainda não foi desenhado.

## Dados pessoais: exclusão de conta e retenção (LGPD)

O texto para o usuário é a página pública `/privacidade` (Política de
Privacidade), linkada no cadastro e no login; o aceite grava a versão
(`PRIVACY_NOTICE_VERSION`). Ela precisa refletir as regras abaixo.

**Excluir a própria conta** (perfil → "Excluir minha conta", `DELETE
/api/auth/account`) é **anonimização**: a linha do usuário fica, sem dado
pessoal, porque as inscrições de aulas passadas dependem dela.

- **Apagado:** nome (vira "Conta removida"), foto, e-mail, celular, senha,
  vínculo com o Google, lado preferido, aceite do aviso, aparelhos de push,
  sessões e **comprovantes** (arquivo e registro — o arquivo costuma trazer
  nome e dados bancários).
- **Inscrições futuras** (de hoje em diante) são removidas pelo caminho
  normal: promove a lista de espera e avisa quem subiu. **Passadas ficam**,
  ligadas a "Conta removida" (histórico de presença).
- **Confirmação:** conta com senha digita a senha (erros contam para o
  bloqueio de login); conta Google confirma na tela. **Admin não exclui por
  aqui** (`403`): o papel vem de `ADMIN_EMAILS` e a conta voltaria a ser
  admin no próximo login.
- Depois de excluída, o celular e o Google ficam livres: um novo cadastro
  cria uma conta nova, sem ligação com a antiga. A busca do admin não mostra
  contas excluídas.

**Aba Senhas do admin:** busca só contas por celular + senha (por pedaço do
nome ou pelo celular inteiro). Conta Google não aparece (não tem senha pra
redefinir) nem convidado, e não há previsão de mesclar os dois tipos de conta.

**Retenção** (`POST /api/jobs/retention`, cron externo, uma vez por dia):

- **Comprovantes** (arquivo + registro) de aulas com mais de
  `RECEIPT_RETENTION_DAYS` dias (padrão 365) são apagados; a inscrição fica.
  Se a contabilidade exigir guardar mais, aumente o valor.
- **Sessões de login vencidas** são apagadas.
- Nome, celular/e-mail e senha ficam enquanto a conta existir. **Ainda não há
  exclusão automática de conta inativa** — decisão da organização (por
  exemplo, avisar e excluir contas sem login há 24 meses).

**Pedido de dados (acesso/portabilidade):** na v1 é atendido pela
organização, sob demanda; o app mostra o que tem de cada pessoa (nome,
celular mascarado, lado, inscrições).

## Fora de escopo (por enquanto)

- Cobrança/pagamento de fato — o aviso de "mediante pagamento" na trava de
  lista é só um aviso de texto, não existe integração de cobrança.
- Notificações por WhatsApp/e-mail, e os avisos push ainda não feitos:
  comprovante avaliado, novo comprovante pro admin, lembrete de trava de
  lista.
- Automação da criação semanal de turmas.
- Testes automatizados.
- Deploy/produção (os Dockerfiles são voltados para desenvolvimento local).
