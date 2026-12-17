# Arquitetura de componentes (frontend)

Este documento define onde cada componente React deve viver neste projeto. O
critério é único: **quantas telas usam o componente**.

## Regra

- **Global** (usado por 2+ telas, ou é estrutura da aplicação como um todo): vai em `src/components/`.
- **Local** (usado por apenas uma tela): vai dentro da pasta da própria tela, em uma subpasta `components/`.

Se um componente local passar a ser usado por outra tela, promova-o para
`src/components/` nesse momento — não antes.

## Estrutura de pastas

```
src/
  components/            # componentes globais
    Button.tsx
    Card.tsx
    CollapsibleSectionHeader.tsx
    Layout.tsx
    index.ts             # barrel: reexporta tudo daqui

  pages/
    AdminPage/
      AdminPage.tsx       # componente da tela — sem index.ts (ver "Telas não têm barrel")
      components/         # componentes usados só pela AdminPage
        AdminTimeSlotSection.tsx
        HorarioBlockEditor.tsx

    PublicPage/
      PublicPage.tsx
      components/
        StudentTimeSlotCard.tsx
        SideSlots.tsx      # colaborador interno do StudentTimeSlotCard

  assets/
    index.ts               # barrel raiz: export * de ./icons
    icons/                 # ícones SVG, compartilhados por qualquer tela
      index.ts
```

## Barrels (`index.ts`)

Cada pasta de componentes globais tem um `index.ts` que reexporta os componentes consumidos **de fora da pasta**. Regras práticas:

- Um arquivo fora da pasta de componentes locais sempre importa do barrel:
  ```ts
  import { Button, Card } from "@components";
  ```

### Componentes Locais (`<Tela>/components/`)

- Um arquivo da pasta de componentes locais sempre importa diretamente, sem a necessidade de um arquivo _index.ts_ na pasta _<Tela>/components_:

  ```ts
  import { StudentTimeSlotCard } from "./components/StudentTimeSlotCard";
  ```

- Dentro da própria pasta, um componente pode importar um colaborador
  interno direto do arquivo, sem passar pelo barrel — evita import
  circular (o barrel reexporta o próprio arquivo que estaria importando
  dele). Exemplo: `StudentTimeSlotCard.tsx` importa `SideSlots` via
  `import { SideSlots } from "./SideSlots"`, não via `"."`.
- Um colaborador interno que não é usado por nada fora da pasta (como
  `SideSlots`) **não precisa** entrar no barrel.

## Telas não têm barrel — são consumidas direto pelo arquivo

`pages/<Tela>/` **não** tem `index.ts`. Um barrel existe pra dar uma
superfície de import estável quando **várias** partes do app importam
**pedaços diferentes** de dentro da pasta — é o caso de `components/` (todo
componente global) e de `domain/` (toda tela reaproveita `service`/hooks de
mais de um domínio). Uma tela não tem esse problema: o único consumidor de
`AdminPage.tsx` é a rota que a registra em `src/App.tsx`, um import só, sem
ninguém mais pedindo pedaços de dentro da pasta — o barrel seria só uma
indireção sem função. Por isso o import é direto no arquivo:

```ts
// src/App.tsx
import { AdminPage } from "./pages/AdminPage/AdminPage";
```

Isso é diferente da regra de alias da seção abaixo só porque `src/App.tsx`
já está na raiz de `src/` — `./pages/AdminPage/AdminPage` é uma descida pra
subpasta, não uma subida com `../`, então continua `./` pela regra normal.

## Import: `./` pro que está do lado, um alias por pasta pra qualquer outra coisa, nunca `../`

Cada pasta de primeiro nível dentro de `src/` (`components`, `domain`,
`pages`, `utils`, `assets`) tem seu próprio alias, declarado em dois
lugares que precisam ficar em sincronia — `tsconfig.json` (`paths`, pro
TypeScript/editor) e `vite.config.ts` (`resolve.alias`, pro bundler em dev
e build):

```
@components → src/components
@domain     → src/domain
@pages      → src/pages
@utils      → src/utils
@assets     → src/assets
```

A regra de quando usar o quê é simples e não depende de contar quantos
níveis de pasta separam os dois arquivos:

- Import de um arquivo **na mesma pasta ou numa subpasta** dela (colaborador
  interno, `./components/X`): fica relativo, com `./`.
- **Qualquer outro import** usa o alias da pasta de primeiro nível
  correspondente — nunca `../`, independente de quantas pastas o arquivo que
  importa está abaixo de `src/`:

```ts
// dentro de src/pages/AdminPage/AdminPage.tsx
import { aulaService, TimeSlotInput, useGetTimeSlotsByDate } from "@domain";

// dentro de src/pages/AdminPage/components/AdminCourtCard.tsx
import { Card } from "@components";
import { Level } from "@domain";
```

Motivo: um `../../../` quebra (ou fica errado silenciosamente) toda vez que
o arquivo muda de pasta — e não dá pra saber só olhando o import "de onde"
ele está subindo sem contar `../` um por um. `@domain` significa a mesma
coisa em qualquer arquivo do projeto, então mover um arquivo de pasta nunca
exige tocar nos imports que apontam pra fora dele. `./` continua válido
porque um colaborador ao lado (`./Modal`, `./components/X`) não sofre esse
problema — a relação entre os dois arquivos não muda se a pasta pai for
movida.

Cada alias também aceita caminho profundo com `/` (`@domain/aula/service`,
`@utils/dateTime`), usado só **dentro** da própria pasta pra contornar
barrel e import circular (ver "Nunca `import *`" e "`export *`: OK no
`index.ts`", abaixo) — de fora da pasta, o import é sempre pelo alias puro
(`@domain`, `@utils`), nunca pelo caminho profundo. `@pages` só tem a forma
`@pages/*` — não existe `src/pages/index.ts` (ver "Telas não têm barrel"),
então o alias sem caminho não resolveria em nada.

## `utils/` e `assets/` também têm barrel, mesmo com pouca coisa dentro

```
src/utils/
  index.ts     # barrel: export * de dateTime/errors/format/http/realtime
  dateTime.ts
  errors.ts
  format.ts
  http.ts
  realtime.ts

src/assets/
  index.ts     # barrel: export * de ./icons
  icons/
    index.ts   # barrel: PeopleIcon, ChevronIcon, CloseIcon
```

Mesma lógica do barrel raiz de `domain/`: de fora da pasta, o import é
sempre pelo `index.ts` (`@utils`, `@assets`), nunca por um arquivo
individual (`@utils/dateTime`, `@assets/icons`) — mesmo quando só se usa
uma função de um arquivo só. `assets/` ganha o barrel **mesmo só tendo
`icons/` dentro** — não é sobre quantos arquivos a pasta tem hoje, é sobre
toda pasta de primeiro nível em `src/` ter a mesma superfície de import
(um alias, um `index.ts`), pra quem importa nunca precisar saber se o que
quer está num arquivo só ou espalhado em vários:

```ts
// ❌ não faça isso
import { formatDateLabel } from "@utils/dateTime";
import { pluralize } from "@utils/format";
import { PeopleIcon } from "@assets/icons";

// ✅ faça isso — um import por pasta, mesmo vindo de arquivos diferentes
import { formatDateLabel, pluralize } from "@utils";
import { PeopleIcon } from "@assets";
```

## Cores: tokens do Tailwind, nunca hex solto

`tailwind.config.js` define as cores da marca como tokens nomeados, não
usados via `bg-[#FBF6EA]` espalhado pelo código:

```js
colors: {
  background: "#FBF6EA", // fundo da tela
  card: "#FFFDF7",       // fundo de Card/Modal — mais claro que o fundo da tela, de propósito
  accent: {
    DEFAULT: "#D86E00",  // botão primário, destaques
    hover: "#B85D00",
    light: "#F0B573",    // estado disabled do botão primário
  },
},
```

Uso: `bg-background` na tela (`Layout.tsx`), `bg-card` em qualquer
superfície elevada (`Card`, `Modal`), `bg-accent`/`hover:bg-accent-hover`/
`disabled:bg-accent-light` no variant `primary` do `Button`. Uma cor nova
da marca vira token aqui antes de ser usada em qualquer componente — nunca
um hex literal numa className.

## `PillGlide`

`components/PillGlide.tsx` é o seletor de uma opção entre poucas com a
pílula que desliza até a opção tocada (segmentos de mesma largura, a pílula
anda por `translateX`; respeita `prefers-reduced-motion`; `radiogroup` com
setas do teclado). Hoje o card da tela pública usa pra o aluno com
`canJoinLowerLevels` escolher a turma (`aulaService.courtLevelsOpenTo` e
`defaultCourtLevel`).

## Componentes que embrulham outros componentes: `Modal`

`components/Modal.tsx` é o wrapper genérico (backdrop, botão de fechar,
`bg-card`) — não sabe nada sobre o que renderiza dentro. Conteúdo
específico (lista de espera, calendário) é um componente **local** próprio
que usa `Modal` por composição, seguindo a mesma regra de global-vs-local
do resto do arquivo:

```ts
// pages/PublicPage/components/WaitlistModal.tsx — só essa tela usa
import { Modal } from "@components";
export function WaitlistModal(...) {
  return <Modal title="Lista de espera" onClose={onClose}>...</Modal>;
}
```

`CalendarModal` (seletor de data com indicação de dias com aula, em
`pages/AdminPage/components/`) segue o mesmo padrão.

## Checklist ao criar um componente novo

1. É usado por mais de uma tela? → `src/components/` + adicionar ao `index.ts` do barrel global.
2. É usado só por uma tela? → `src/pages/<Tela>/components/` + consumir diretamente na tela via `./components/<Componente>`.
3. É um colaborador interno de outro componente local, sem uso externo à
   pasta? → mesma pasta `components/` da tela
4. Importe com `@components` (nunca `../../components` ou similar) — ver
   "Import: `./` pro que está do lado, um alias por pasta pra qualquer
   outra coisa".

# Camada de domínio (`src/domain/`)

Toda lógica que não é puramente visual — chamadas de rede, regras de
negócio, orquestração de uma ação do usuário — sai dos arquivos `.tsx` e vai
para `src/domain/<dominio>/`. Um domínio é um substantivo do negócio:
`aula`, `enrollment`, `usuario`, etc. Cada domínio tem 4 partes e um
`index.ts` próprio, e **`src/domain/index.ts` (na raiz de `domain/`)
agrupa todos os domínios num barrel só** — é essa raiz, não o `index.ts` de
cada domínio, a porta de entrada pra quem está fora de `domain/`:

```
src/domain/
  index.ts            # barrel raiz: export * de auth/aula/enrollment/level/receipt/install/push/user/student — importe por aqui de fora de domain/
  queryKeys.ts        # enum + builders de queryKey, compartilhado entre domínios, não entra no barrel raiz

  aula/                 # horários (a unidade de inscrição), quadras, níveis e o rascunho do dia
    types.ts           # shapes que vêm da API (e tipos derivados delas)
    api.ts              # chamadas HTTP cruas, uma função por endpoint
    service.ts           # espelha o api.ts 1:1 + funções puras de negócio (turma por nível — `placeInTurma`, rótulos das turmas, rascunho)
    useCases/             # uma ação da tela = um arquivo: função interna + hook
      getTimeSlotsByDate.ts  # useGetTimeSlotsByDate
      getTimeSlotById.ts     # useGetTimeSlotById (visão pública: só nomes)
      getTimeSlotAdminDetailById.ts # useGetTimeSlotAdminDetailById (admin: nível, quadra, comprovantes)
      getClassDraft.ts       # useGetClassDraft (rascunho do dia, do localStorage; `null` = sem rascunho)
      saveClassDraft.ts      # useSaveClassDraft (grava/descarta o rascunho — a tela edita com as funções puras do service)
      publishClassDraft.ts   # usePublishClassDraft ("Postar turmas": POST /time-slots/bulk com horários + quadras + inscrições, depois apaga o rascunho)
      updateTimeSlot.ts      # useUpdateTimeSlot (início/fim/trava)
      deleteTimeSlot.ts      # useDeleteTimeSlot
      addCourt.ts            # useAddCourt (turma nova num horário postado)
      updateCourt.ts         # useUpdateCourt (nível — só com a turma vazia — e/ou vagas; "Editar" do card da turma)
      deleteCourt.ts         # useDeleteCourt
      getOpeningNotificationToday.ts # useGetOpeningNotificationToday (último aviso "turmas abertas" de hoje)
      notifyClassesOpened.ts # useNotifyClassesOpened (admin: push "turmas abertas"; `force` = repetir no dia)
      index.ts               # barrel: reexporta só os hooks
    index.ts             # barrel do domínio: export * de types/api/service/useCases

  enrollment/
    types.ts
    api.ts
    service.ts
    useCases/
      enrollStudent.ts        # useEnrollStudent (usuário logado)
      adminEnrollStudent.ts   # useAdminEnrollStudent (usuário cadastrado)
      cancelMyEnrollment.ts   # useCancelMyEnrollment
      getMyEnrollments.ts     # useGetMyEnrollments
      index.ts
    index.ts             # barrel do domínio: export * de types/api/service/useCases

  level/                # níveis de aula (`Level = { id, name, position, canJoinLowerLevels }`), vindos de GET /levels
    types.ts               # `Level`
    service.ts             # + puras: `isSameLevel` (compara por id), `shortLevelName` (nome curto pro celular), `canUseCourtOfLevel`/`courtPreference` (em quais turmas o nível entra; mesma regra do backend), `levelRank` (ordem na lista), `findLevelById`
    useCases/
      getLevels.ts           # useGetLevels — a única fonte da lista de níveis (seletores, filtros, ordem); nunca uma lista fixa no código

  student/              # alunos do admin: as contas, com o nível de cada uma
    service.ts             # + puras: filtros/contagem por nível, busca por nome sem acento
    useCases/
      getStudents.ts         # useGetStudents (lista inteira — tela "Alunos")
      createGuest.ts         # useCreateGuest (admin cadastra convidado: conta sem login, só apelido)
      searchStudents.ts      # useSearchStudents (busca de inscrever, a partir de 2 letras)
      setStudentLevel.ts     # useSetStudentLevel (atualização otimista; volta se der erro)

  auth/                 # sessão: usuário logado, login com Google ou celular, cadastro, troca de senha, logout
    useCases/
      getMe.ts               # useGetMe — `data: null` = deslogado
      loadGoogleSignIn.ts    # useLoadGoogleSignIn — script do Google
      logout.ts              # useLogout — desinscreve o push e sai

  install/              # app na tela de início: sistema do aparelho, app instalado, pedido nativo
    service.ts             # getPlatform/isIos/isInstalled (o push também usa), vídeo do tutorial
    useCases/
      promptInstall.ts       # usePromptInstall — pedido nativo do Chrome/Edge/Android

  user/                 # perfil do próprio usuário
    useCases/
      updateMyName.ts        # useUpdateMyName
      updateMyPreferredSide.ts # useUpdateMyPreferredSide
```

Fora de `domain/` (tela, componente global), o import é sempre pelo barrel
raiz, nunca pelo barrel de um domínio específico — mesmo quando só se usa
coisa de um domínio só, pra manter um lugar único de import em todo o app:

```ts
// ❌ não faça isso fora de domain/
import { aulaService } from "@domain/aula";
import { enrollmentService } from "@domain/enrollment";

// ✅ faça isso — os dois num import só, mesmo vindo de domínios diferentes
import { aulaService, enrollmentService } from "@domain";
```

Um arquivo com colaboradores de mais de um domínio (comum em componente que
mistura aula + inscrição, tipo `StudentTimeSlotCard`) faz **um** import
só de `@domain`, nunca um por domínio — o barrel raiz existe exatamente
pra isso. `queryKeys.ts` fica de fora do barrel raiz porque é consumido só
de dentro de `domain/` (pelos `useCases/`), nunca por uma tela.

Isso não muda a regra de import **dentro** de `domain/`: um `useCase` ou um
`types.ts` de outro domínio continua importando o arquivo direto
(`@domain/aula/service`, `@domain/enrollment/types`), nunca pelo barrel
raiz nem pelo barrel do próprio domínio — importar `@domain` de dentro de
`domain/aula/useCases/algo.ts` seria circular (o barrel raiz reexporta
`aula`, que reexporta `useCases/`, que importaria de volta o barrel raiz).

Resumo da regra do alias, que vale pra todo arquivo novo ou reescrito:

- **Dentro de `domain/`** → `@domain/<domínio>/<arquivo>` (ex:
  `@domain/auth/service`, `@domain/queryKeys`), ou `./` pro arquivo ao
  lado. Esse caminho profundo existe no `tsconfig.json` como
  `"@domain/*"` (o Vite já resolve qualquer subcaminho de `@domain`).
- **Fora de `domain/`** → só `@domain`, nunca o caminho profundo.

Alguns `useCases/` mais antigos ainda importam `@domain` por dentro
(funciona porque os símbolos só são usados dentro de funções, depois de o
ciclo de módulos resolver); quando um deles for mexido, troque pro caminho
profundo — não precisa converter os outros de uma vez.

## Export de `api.ts`/`service.ts`: uma const no final do arquivo, não `export` espalhado

`api.ts` e `service.ts` não marcam cada função como `export` onde ela é
declarada. Toda função do arquivo é declarada **sem** `export`, e só ao
final do arquivo entra uma única const, nomeada `<dominio>Api`/
`<dominio>Service`, agrupando o que é público:

```ts
// domain/aula/api.ts
function getTimeSlotsByDate(date: string) { ... }
function getTimeSlotById(id: number) { ... }
// ...

export const aulaApi = {
  getTimeSlotsByDate,
  getTimeSlotById,
  // ...
};
```

```ts
// domain/aula/service.ts
import { aulaApi } from "./api";

function getTimeSlotsByDate(date: string) {
  return aulaApi.getTimeSlotsByDate(date);
}
// ...

export const aulaService = {
  getTimeSlotsByDate,
  // ...
};
```

Motivo: a superfície pública do módulo fica visível num único lugar (a
const no final), em vez de espalhada como um `export` por função no meio do
arquivo — para saber o que um arquivo expõe, basta olhar a const, não ler o
arquivo inteiro caçando `export`. Constantes internas usadas só dentro do
arquivo (`DEFAULT_COURT_CAPACITY`, `DRAFT_STORAGE_KEY`, etc.) e helpers privados
(`readStorage`, `writeStorage`) continuam sem `export` e de fora da const —
só entra na const o que é de fato parte da API pública do módulo.

Isso vale para **todo arquivo novo de `api.ts`/`service.ts`** na camada de
domínio, a partir de agora — é o padrão a seguir daqui para frente.
`types.ts` fica de fora dessa regra (tipos não entram numa const em
runtime, continuam com `export type`/`export interface` individual). Os
**hooks de `useCases/` também ficam de fora** — cada arquivo já expõe só
um hook, então não há "export espalhado" para resolver ali, e eles
precisam sair soltos por serem chamados por nome direto pela tela (ver
próxima seção).

## Nunca `import *` — importe exatamente o que você for usar

Nenhum arquivo, dentro ou fora de `domain/`, importa um módulo inteiro como
namespace. Isso vale tanto para valor (`import * as api from "./api"`)
quanto para tipo (`import type * as aulaTypes from "./types"`) — os dois
são proibidos. O import lista, por nome, exatamente os símbolos usados
naquele arquivo:

```ts
// ❌ não faça isso
import * as api from "./api";
import type * as aulaTypes from "./types";
api.getTimeSlotById(id);
const slot: aulaTypes.TimeSlotSummary = slots[0];

// ✅ faça isso
import { aulaApi } from "./api";
import { TimeSlotSummary } from "./types";
aulaApi.getTimeSlotById(id);
const slot: TimeSlotSummary = slots[0];
```

Motivo: um import nomeado é rastreável — `grep`/"find usages" no nome
importado mostra exatamente quem usa o quê. Um `import *` esconde isso
atrás de um namespace opaco montado só naquele arquivo, e some com a
distinção entre "isso é tipo" e "isso é valor" (que o `import type *`
também apagava). Essa regra vale mesmo quando o módulo importado só tem uma
única coisa pública (como `api.ts`/`service.ts` — ver seção acima): o
import continua nomeado (`import { aulaApi } from "./api"`), nunca `import

- as aulaApi from "./api"`.

## `export *`: OK no `index.ts` do domínio, porque cada arquivo já curou o que é público

Ao contrário do import, **`export *` é o padrão** no `index.ts` de cada
domínio — repassando tudo que cada arquivo interno já decidiu expor:

```ts
// domain/aula/index.ts
export * from "./types";
export * from "./api";
export * from "./service";
export * from "./useCases";
```

Isso é seguro porque a curadoria do que é público já aconteceu **um nível
abaixo**, em cada arquivo: `types.ts` só tem `export type`/`export
interface` para os shapes que devem ser públicos; `api.ts`/`service.ts` só
expõem a const única (`aulaApi`/`aulaService`) e tudo o mais no arquivo é
função/const sem `export`; `useCases/index.ts` só reexporta os hooks. Um
`export *` num arquivo assim não vaza nada de interno — ele só pode repassar
o que já foi deliberadamente marcado `export`. Por isso o `index.ts` do
domínio não precisa (e não deve) enumerar nomes ou namespacear com `export

- as X from`.

De fora de `domain/` (tela, componente global), o import é **sempre** pelo
barrel raiz `@domain` — nunca `@domain/aula` (barrel de um domínio
específico), nunca `@domain/aula/service`, nunca `@domain/aula/types`,
nunca `@domain/aula/useCases` direto — e, seguindo a regra de import acima,
sempre nomeando exatamente o que é usado, nunca como namespace:

```ts
// dentro de src/pages/PublicPage/components/StudentTimeSlotCard.tsx
import {
  aulaService,
  TimeSlotSummary,
  useGetTimeSlotById,
  enrollmentService,
  Side,
  useCancelMyEnrollment,
  useEnrollStudent,
} from "@domain";

type Props = { timeSlot: TimeSlotSummary };
// aulaService.isTimeSlotFull(timeSlot), aulaService.getSideCapacity(timeSlot.courts)
// enrollmentService.sideLabel(side)
```

`aulaService`/`enrollmentService` são importados por nome como qualquer
outro símbolo — o fato de serem um objeto agrupando vários métodos (ver
seção anterior) não muda a regra de import, só significa que "o que se usa
daquele arquivo" já vem pré-agrupado num nome só.

**Dentro** da própria pasta do domínio (o `service.ts` chamando `api.ts`, um
`useCase` chamando `service.ts`), o import é **direto no arquivo** — `./api`
quando os dois arquivos estão na mesma pasta (`service.ts` → `api.ts`), `@domain/aula/service`
quando não estão (`useCases/getTimeSlotById.ts` → `service.ts`, um nível
acima) — nunca através do `index.ts` do próprio domínio, senão vira import
circular (o `index.ts` reexporta `useCases/`, que importaria de volta o
`index.ts` que o contém). É a mesma regra já usada para colaboradores
internos de componentes locais.

## Nomeação: a função conta o que ela faz

Todo nome de ação — em `api.ts`, `service.ts` e `useCases/` — é um verbo +
o que está sendo afetado, deixando o parâmetro necessário óbvio pelo nome,
sem precisar abrir o arquivo:

- "Estou criando os horários de um dia" → `createTimeSlotsForDay(input)`
- "Estou postando o rascunho do dia" → `publishClassDraft(draft)`
- "Estou pegando os horários de uma data" → `getTimeSlotsByDate(date)`
- "Estou pegando um horário pelo id" → `getTimeSlotById(id)`
- "Estou me inscrevendo num horário (usuário da sessão)" →
  `enrollMeInTimeSlot(timeSlotId)`
- "Estou cancelando a minha inscrição num horário" →
  `cancelMyEnrollmentInTimeSlot(timeSlotId)`

Evite nomes genéricos (`update`, `fetchData`, `handleSubmit`) e payloads
opacos (`{ ...payload }`) quando os parâmetros nomeados deixam a assinatura
autoexplicativa.

## O que vai em cada arquivo

- **`types.ts`** — só os formatos de dados que a API devolve/recebe. Nada de
  tipo de `Props` de componente aqui.
- **`api.ts`** — um `fetch` por endpoint, sem regra de negócio. Só monta a
  request e devolve a resposta tipada, via `handleResponse` de
  `src/utils/http.ts`.
- **`service.ts`** tem duas categorias de função, e ambas podem ter o
  **mesmo nome** da função correspondente em `api.ts` — isso é esperado, não
  um code smell, porque a cadeia de chamada é estrita (ver seção abaixo):
  - **Espelho do `api.ts`**: uma função por chamada de rede, mesmo nome,
    corpo de uma linha (`return api.getTimeSlotById(id)`). Existe **só** para
    alimentar o caso de uso correspondente — é a única razão dessa função
    existir, então a tela nunca a chama (ver "Regra de import entre as
    camadas", abaixo).
  - **Funções puras de negócio**: sem I/O, síncronas, mas que só fazem
    sentido porque conhecem um tipo/regra do domínio — agrupar aulas por
    horário (`TimeSlotSummary`), calcular capacidade de um lado da
    quadra, dizer se um aluno pode jogar numa quadra pelo nível (`canJoinCourtLevel`),
    traduzir um `Side`/`ReceiptStatus` pra label. Essas a tela **pode**
    chamar direto pelo objeto exportado (`aulaService.isTimeSlotFull(...)`).

  O teste pra saber se uma função pura é "de negócio" (fica em `service.ts`)
  ou é só um **util genérico**: ela precisa conhecer algum tipo ou regra
  desse domínio pra existir? `getSideCapacity(capacity)` sim — só faz
  sentido porque "lado da quadra" é um conceito de `aula`. Já uma função
  como `addOneHour(startTime: string)` (soma 60 min numa string `"HH:MM"`)
  não sabe nada sobre aula, turma ou inscrição — é matemática de horário
  pura, o tipo de coisa que qualquer tela de qualquer domínio poderia
  precisar. Essa foi promovida de `aula/service.ts` pra `src/utils/date.ts`
  quando notamos o cheiro: um "serviço" que não referenciava nenhum tipo do
  domínio era, na prática, um util disfarçado. Ao adicionar uma função pura
  nova em `service.ts`, faça esse teste antes — se ela não toca em nenhum
  tipo/constante do próprio domínio, o lugar certo é `src/utils/`, não
  `domain/<dominio>/service.ts`.

- **`useCases/`** — uma pasta, um arquivo por ação que a tela dispara
  (criar, listar, cancelar, remover...). Cada arquivo tem **duas partes**,
  mas só uma é exportada:
  1. Uma função async **interna** (sem `export`), que chama `service.ts`
     (nunca `api.ts` direto) e é o **único** ponto que trata erro: captura
     qualquer coisa que o `service`/`api` jogue e relança um `Error` com
     mensagem amigável, via `toActionError` de `src/utils/errors.ts`.
  2. O hook React (`useXxx`), **exportado**, que embrulha essa função com
     `useQuery`/`useMutation` (`@tanstack/react-query`) — é o único jeito
     de a tela chegar nessa ação. A tela nunca vê a função async, só o
     hook:
  ```ts
  // domain/aula/useCases/getTimeSlotsByDate.ts
  async function getTimeSlotsByDate(date: string) {
    try {
      return await aulaService.getTimeSlotsByDate(date);
    } catch (err) {
      throw toActionError(err, "Erro ao carregar aulas");
    }
  }

  export function useGetTimeSlotsByDate(date: string) {
    return useQuery({
      queryKey: queryKeys.timeSlots.byDate(date),
      queryFn: () => getTimeSlotsByDate(date),
      refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    });
  }
  ```
  Mesmo um caso de uso que só repassa para o `service` (ex.:
  `getTimeSlotsByDate`) ganha seu arquivo — é o que garante que a tela nunca
  precisa de `try/catch`, `queryKey` manual, nem `useQuery`/`useMutation`
  crus (ver seção de telas, abaixo).

## Estado local que a tela edita muito: rascunho no cache do react-query

O rascunho de turmas do admin (`ClassDraft`) não vem da API, mas segue o
mesmo caminho de qualquer dado de domínio, no padrão do convite de push
(`useGetPushInviteDismissed`/`useDismissPushInvite`):

- **Storage no `service.ts`** (`readClassDraft`/`saveClassDraft`/
  `clearClassDraft`), com `try/catch` — `localStorage` pode lançar.
- **Edições como funções puras no `service.ts`**
  (`addEnrolleeToDraftTimeSlot`, `removeCourtFromDraft`,
  `previewDraftTimeSlot`...): recebem o rascunho e devolvem um novo. As que
  acrescentam turma (`addCourtToDraftTimeSlot`, `addTimeSlotToDraft`)
  recebem também a lista de níveis (`useGetLevels`), pra escolher o nível da
  turma nova. O rascunho guarda o nível como `{ id, name }`; um rascunho de
  antes dos níveis virarem tabela (nível em texto) é descartado na leitura. A tela
  chama direto (são leitura/transformação) e entrega o resultado a **uma**
  mutation só, `useSaveClassDraft` — em vez de um hook por tipo de edição.
- **Leitura via `useGetClassDraft`** (`staleTime: Infinity`, key
  `queryKeys.classDraft`). As mutations atualizam o cache com
  `setQueryData`, não `invalidateQueries`: o cache é a fonte da verdade
  mesmo quando o storage falhou, então não dá pra "reler".
- A key fica **fora** de `queryKeys.timeSlots` de propósito: invalidar as
  turmas (ex. depois de postar) não deve reler o rascunho.

## `queryKeys.ts`: um enum central, não strings soltas

`src/domain/queryKeys.ts` — um arquivo só, compartilhado por **todos** os
domínios (não um por domínio), porque uma mutation de `enrollment` precisa
invalidar dados de `aula`, e as duas pontas têm que apontar pro mesmo
identificador:

```ts
export enum DomainQueryKey {
  TimeSlots = "timeSlots",
  TimeSlotDetail = "timeSlot",
}

export const queryKeys = {
  timeSlots: {
    all: [DomainQueryKey.TimeSlots] as const,
    byDate: (date: string) => [DomainQueryKey.TimeSlots, date] as const,
    detail: (id: number) => [DomainQueryKey.TimeSlotDetail, id] as const,
  },
};
```

Nenhum hook monta `["classes", date]` na mão — todos usam
`queryKeys.timeSlots.byDate(date)`. Ao adicionar a entidade de um novo
domínio, acrescente um `enum` member + uma entrada em `queryKeys` aqui,
nunca strings literais espalhadas pelos hooks.

## Regra de import entre as camadas

```
tela (.tsx) → hook do useCase (trata erro) → service.ts (espelho do api) → api.ts (fetch)
                                           ↘
                                             service.ts (funções puras) — tela também pode chamar direto
```

- **`api.ts`** só é chamado por **`service.ts`** — nunca por um caso de uso
  ou por uma tela diretamente.
- Das funções em **`service.ts`** que espelham o `api.ts` (fazem I/O), só o
  **hook do caso de uso correspondente** chama — a tela nunca chama, e nem
  a função async interna do caso de uso é exportada para fora do arquivo.
- Das funções **puras** de `service.ts` (sem I/O, sem chamada de rede), a
  tela pode chamar direto (via o objeto `aulaService`/`enrollmentService`
  importado do `index.ts` do domínio) — são leitura/transformação, não
  precisam de caso de uso nem de tratamento de erro.
- Um caso de uso pode compor lógica de outro domínio quando a ação cruza
  domínios. Exemplo: `auth/useCases/logout.ts` chama
  `pushService.disable()` (desinscreve o push deste aparelho, best-effort)
  e depois `authService.logout()` — as duas chamadas, nessa ordem, são o
  "caso de uso" por trás do hook `useLogout` (ver "Sessão e login", abaixo).

## Telas: `data`, `isLoading`, `isError` — nunca `useQuery`/`useMutation` cru

A tela não chama `@tanstack/react-query` diretamente, não monta `queryKey`
à mão, e não escreve `try/catch`. Ela só chama o **hook** exportado pelo
caso de uso e reage ao que ele devolve — o `QueryClientProvider` global
fica em `src/main.tsx`, mas isso é implementação, não algo que a tela
precisa saber:

```ts
const {
  data: sessions = [],
  isLoading,
  isError,
  error,
} = useGetTimeSlotsByDate(date);
```

```ts
const enrollMutation = useEnrollStudent(session.id);
// no JSX: enrollMutation.mutate(side), enrollMutation.isPending, enrollMutation.error?.message
```

- **Query keys** vivem em `domain/queryKeys.ts`
  (`queryKeys.timeSlots.byDate(date)`, `queryKeys.timeSlots.detail(id)`,
  `queryKeys.timeSlots.all`) — nenhuma tela ou hook escreve o array da key à
  mão, evitando o key de uma tela não bater com o `invalidateQueries` de
  outro domínio.
- A invalidação de cache (o que recarrega depois de uma mutation) é
  responsabilidade do **hook do caso de uso**, não da tela: o `onSuccess`
  que chama `queryClient.invalidateQueries` mora dentro do
  `useEnrollStudent`/`usePublishClassDraft`/etc., não em cada componente
  que os usa. Isso substitui a antiga prop `onChange` passada manualmente
  entre componentes.
- Estado de UI local que uma ação de sucesso precisa mexer (fechar um
  formulário, limpar um input) continua na tela — passe um `onSuccess` na
  **chamada** de `.mutate(vars, { onSuccess: ... })`; ele roda em conjunto
  com o `onSuccess` de invalidação já embutido no hook, não no lugar dele.
- `error` já vem tipado como `Error` porque todo caso de uso só lança
  `Error` (via `toActionError`) — a tela nunca precisa de
  `err instanceof Error ? ... : ...`.
- Um fetch disparado por clique (não por render), como o modal de lista de
  espera, também usa o hook de query — com a opção `{ enabled: <condição> }`
  passada pra ele, em vez de `useState` + `useEffect` manuais.
- Um dado que precisa parecer "ao vivo" (vagas mudando enquanto a tela está
  aberta) usa `refetchInterval` **dentro do hook do caso de uso** (ver
  `LIVE_REFRESH_INTERVAL_MS` em `src/utils/realtime.ts`), não em cada tela
  que o consome.

## Checklist ao criar uma funcionalidade nova de domínio

1. O dado vem do backend? → o formato entra em `types.ts` do domínio certo.
2. É uma chamada de rede nova? → função nova em `api.ts` (sem lógica) + a
   função espelho correspondente em `service.ts`.
3. É uma regra de negócio pura (cálculo, agrupamento, validação local)? →
   função nova em `service.ts`, sem espelho em `api.ts`.
4. É uma ação que a tela dispara (um clique, um submit)? → arquivo novo em
   `useCases/` com a função async **sem `export`** (`try/catch` +
   `toActionError`) e o hook `useXxx` **exportado**
   (`useQuery`/`useMutation`, com `queryKey` vindo de `domain/queryKeys.ts`
   e a invalidação no `onSuccess`) — só o hook entra no `useCases/index.ts`.
5. Na tela, uma ação de I/O (item 2/4) entra via o **hook** importado do
   `index.ts` raiz do domínio — nunca `api.ts`, nunca o espelho de
   `service.ts`, nunca `useQuery`/`useMutation` cru, nunca `try/catch`
   manual, nunca um import de subpasta (`domain/aula/service`,
   `domain/aula/useCases`, etc.). Uma leitura pura (item 3) é chamada via
   o objeto `aulaService`/`enrollmentService`, também importado do
   `index.ts` raiz do domínio.

# Sessão e login (domínios `auth` e `user`)

**Quem é o usuário vem sempre da sessão**, nunca de um nome guardado no
aparelho: não existe mais "Quem é você?" nem nome por turma no
`localStorage`. `useGetMe()` é a fonte única — `data` é o `Me`
(`{ id, name, email, photoUrl, role }` — `email` pode vir `null`: o
backend guarda criptografado e nem sempre consegue decifrar) ou `null` se ninguém está logado
(o `authApi.getMe` converte o 401 final em `null`, então "deslogado" não é
erro). Na abertura do app, o `apiFetch` tenta renovar a sessão pelo
refresh token antes de devolver esse 401, então quem tem sessão válida não
vê "Entrar" piscar — e o cabeçalho não mostra nada enquanto a sessão
carrega.

- **Cabeçalho (`Layout`):** "Entrar" quando deslogado; logado, a foto do
  Google em círculo (`Avatar`, com a inicial do nome se não houver foto ou
  ela não carregar) levando a `/perfil`. O link "Admin" só aparece pra
  `role === "ADMIN"`.
- **"Estou inscrito neste horário?"**: a lista pública só tem nomes, então
  a `PublicPage` busca "minhas aulas" (`useGetMyEnrollments`, uma query só
  pra tela toda, habilitada só com login) e passa a inscrição de cada card
  via `enrollmentService.findMyEnrollmentInTimeSlot`. As mutations de
  inscrever/cancelar esperam essa query recarregar antes de terminar, pra o
  botão não piscar de volta.
- **Deslogado tentando participar:** o botão vira "Entrar para participar" e
  leva ao `/login` com `state.from` = `/?data=<dia>&horario=<id>` (o login
  oferece criar conta por celular). A `PublicPage` lê a data e o horário da
  URL, abre aquele card e rola até ele. Não existe inscrição sem conta.
- **Nível:** `me.level` aparece no perfil. Na tela pública, logado com
  nível, o card de um horário sem turma do nível dele
  (`aulaService.hasCourtForLevel`) mostra o aviso no lugar do botão — a
  mesma regra que o backend confere.
- **Turmas por nível:** a tela pública mostra as turmas de cada horário
  (`CourtLineups`, pelo nível, com `aulaService.turmaLabelsOf` numerando
  níveis repetidos) e quem aguarda nível. No admin, o card do horário
  classifica quem aguarda nível com `useSetStudentLevel` (o backend coloca
  a pessoa na turma; o hook recarrega os horários).
- **Visão do admin:** as telas do admin usam `useGetTimeSlotAdminDetailById`
  (rota `/:id/admin`, com `userId`, nível, quadra e comprovante); a pública usa `useGetTimeSlotById` (só nome e
  lado). A aba "Alunos" (`/admin/alunos`) lista as contas (`useGetStudents`)
  pra classificar o nível.

## Rotas protegidas: `RequireAuth` e `RequireAdmin`

Dois componentes de rota (`<Route element={<RequireAuth />}>` em
`App.tsx`), no mesmo formato do `Outlet`:

- `RequireAuth` — `/minhas-aulas`, `/perfil`. Sem sessão: `<Navigate
  to="/login" state={{ from }} />`.
- `RequireAdmin` — `/admin*`. Sem sessão, igual; logado como aluno, vai
  pra `/` (o backend responderia 403 de qualquer jeito).

A `LoginPage` guarda o `from` (`authService.rememberLoginReturnPath`) e,
quando a sessão aparece, navega pra ele (`takeLoginReturnPath`, que lê e
apaga). Fica no `localStorage`, não no state do router, porque o login sai
do app e volta numa página nova (ver abaixo). Só caminho interno (`/...`,
nunca `//...`) é aceito.

## Login e cadastro por celular + senha

Alternativa ao Google, só pra aluno (backend: DOMAIN_RULES.md, "Conta por
celular + senha"). Não depende de redirect: é um POST JSON normal.

- **`LoginPage`** tem o botão do Google e, abaixo, o formulário de celular e
  senha (`useLoginWithPhone`), com link pra `/cadastro`. "Esqueceu a senha?"
  manda falar com a organização (v1: reset feito pelo admin).
- **`CadastroPage`** (`/cadastro`, pública): nome, celular, lado, senha,
  confirmação e aceite do aviso de privacidade (`useRegister`). O backend já
  abre a sessão; a tela segue pro caminho guardado (`takeLoginReturnPath`).
- `authApi.register`/`loginWithPhone` usam `fetch` direto, **não** `apiFetch`:
  um 401 ali é "celular ou senha incorretos", não sessão vencida pra renovar.
  `changePassword` usa `apiFetch` (o backend devolve 400, não 401, pra senha
  atual errada).
- **Senha provisória:** `Me.mustChangePassword` (o admin redefiniu) faz a
  `RequireAuth` mandar tudo pro `/perfil`, onde o card "Trocar senha"
  aparece (só quando `Me.hasPassword`; conta Google não tem senha). O backend
  não impõe isso nas outras rotas, só o front.
- **`PrivacidadePage`** (`/privacidade`, pública): Política de Privacidade
  (LGPD). O cadastro só linka pra ela (abre em outra aba) e o aceite grava a
  versão. **Preencher `CONTROLLER_NAME` e `CONTACT`** no topo do arquivo antes
  de publicar; mudou o texto, mude `VERSION` aqui e `PRIVACY_NOTICE_VERSION`
  no backend.
- **`AdminUsersPage`** (`/admin/senhas`, aba "Senhas"): busca aluno (nome, e-mail ou celular
  inteiros) e "Redefinir senha", que mostra a senha provisória uma única vez.
- O celular só aparece mascarado (`Me.phone`, `UserSearchResult.phone`).
- **Excluir conta:** card no fim do `/perfil` (não aparece pra admin), com
  confirmação e, pra conta com senha, a senha (`useDeleteAccount`, que como o
  logout desinscreve o push e limpa o cache). O erro de senha volta como
  400, não 401.

## Login com Google: fluxo de **redirect**, não popup

O botão é o oficial do Google Identity Services, carregado em runtime com
`ux_mode: "redirect"`, `login_uri` = `window.location.origin +
"/api/auth/google/callback"` (fixo — não depende de `VITE_API_URL`: os
cookies precisam ser gravados na origem do front, e essa é a URL
cadastrada no console do Google) e um `nonce` pedido ao backend:

1. `useLoadGoogleSignIn` carrega o script e chama
   `authService.startGoogleLogin()` → `POST /api/auth/google/nonce`. O
   backend grava um segredo no cookie httpOnly `login_nonce` (o JavaScript
   nunca o vê) e devolve só o nonce (hash do segredo), que vai pro botão.
   Um nonce novo é pedido a cada 8 min (a tentativa vale 10) e a cada
   visita à tela.
2. O botão leva a página inteira pro Google, que faz um POST de
   formulário pro `login_uri` (backend, via proxy do Vite em dev e rewrite
   da Vercel em produção) com o ID token, que traz o nonce.
3. O backend confere o nonce contra o cookie **deste** navegador e
   responde 303 pra `/login?status=ok` (sessão aberta) ou
   `/login?erro=<código>` (mensagem via `authService.loginErrorMessage`).
   Sem o cookie — tentativa vencida/usada, ou o Google voltou num navegador
   com outros cookies — é `?erro=tentativa-expirada`: não existe jeito de
   concluir o login em outro navegador.

Detalhes de segurança no ARCHITECTURE do backend.

**Safari em `http://localhost` não funciona:** o cookie `login_nonce` é
`SameSite=None; Secure` (precisa voltar no POST cross-site do Google), e o
Safari não grava cookie `Secure` em http. Chrome e Firefox aceitam em
localhost. Pra testar no Safari (Mac ou iPhone), use o túnel HTTPS.

**Por que redirect, e o que ainda é suposição.** A escolha parte de relatos
de que, no iPhone, o app instalado na tela de início (modo standalone)
não completa o popup de OAuth: o popup abre fora do contexto do app e não
consegue devolver o resultado à janela que o abriu. **Isso não foi
validado num aparelho** neste projeto. Com redirect, o esperado é que a
ida ao Google e a volta aconteçam dentro do próprio app instalado — aí o
cookie `login_nonce` volta e os cookies de sessão ficam no armazenamento
do app (que no iOS é separado do Safari). Usamos redirect em todo
navegador, não só no iOS instalado, pra ter um fluxo só. Custo: a página
recarrega no login (por isso o caminho de volta fica guardado).

**Se o teste no iPhone mostrar que o redirect volta num pote de cookies
diferente do app instalado** (ex: o iOS abre o Google num navegador
sobreposto e o callback cai lá, com `?erro=tentativa-expirada`), a
alternativa planejada é um **resgate com código digitado pela pessoa**: o
navegador onde o Google voltou mostra um código curto, o backend guarda só
o hash dele, o app instalado pede o código e aceita poucas tentativas (~5),
e vale considerar bloquear esse caminho pra contas ADMIN. **Não** um
resgate automático (o app resgatando sozinho a sessão confirmada em outro
navegador): sem nada que ligue o navegador que confirmou ao que resgata,
um atacante consegue montar um link de login com um nonce dele, mandar pra
vítima e resgatar a sessão dela.

Configuração: `VITE_GOOGLE_CLIENT_ID` (o mesmo `GOOGLE_CLIENT_ID` do
backend). No console do Google, a origem do front em "Origens JavaScript
autorizadas" e `<origem>/api/auth/google/callback` em "URIs de
redirecionamento autorizados". Sem a variável, a tela de login mostra o
erro em vez do botão.

## Sessão que acaba no meio do uso

Quando o `apiFetch` tenta renovar e o refresh responde 401 (sessão vencida
ou revogada), ele avisa os ouvintes de `onSessionExpired`
(`utils/http.ts`). `useClearSessionOnExpiry`, montado no `Layout`, zera
`queryKeys.auth.me` e remove "minhas aulas": o cabeçalho volta pra
"Entrar" e `RequireAuth`/`RequireAdmin` mandam pro login, em vez de a tela
ficar mostrando erros. Falha de rede na renovação não dispara isso.

## Logout: um lugar só (`useLogout`)

`auth/useCases/logout.ts` é o único caminho de saída. Antes de chamar o
backend, faz `await pushService.disable().catch(() => {})`: desinscrever o
push deste aparelho precisa da sessão ainda válida, e é best-effort — se
falhar, a pessoa sai mesmo assim. Depois do logout, `queryClient.clear()`
(nada do usuário anterior sobra em cache, inclusive o status do push) e
`me` já marcado como `null`. O botão "Sair" fica no `/perfil`.

# PWA e service worker (`src/sw.ts`)

O app é instalável (manifest gerado pelo `vite-plugin-pwa` em
`vite.config.ts`, ícones em `public/`) e tem um service worker escrito à
mão, `src/sw.ts`, **só para notificações push**:

- **Sem cache e sem handler de `fetch`.** O site sempre carrega da rede,
  igual a antes do PWA — não existe "versão velha presa no cache" para
  depurar. Se um dia entrar modo offline, isso é uma decisão nova, não um
  ajuste no sw.ts atual.
- **O `sw.ts` não importa nada de `src/`.** Ele roda num contexto separado
  (sem DOM, sem React, sem aliases); o shape do payload (`PushPayload`) é
  repetido lá de propósito e precisa bater com o `PushPayload` do backend
  (`apps/backend/src/lib/push-service.ts`).
- **No `pnpm dev` o service worker também roda** (`devOptions.enabled`),
  gerado em `dev-dist/` (ignorado no git e no lint).

## Domínio `push`: o `service.ts` fala com o navegador, não só com a API

Diferente dos outros domínios, boa parte do `push/service.ts` não espelha
o `api.ts`: ele lê permissão (`Notification.permission`), inscrição
(`pushManager`) e se o app está instalado (`display-mode: standalone`).
Por isso o "status" (`useGetPushStatus`) é uma query de estado **local do
aparelho**, não do servidor — continua sob `queryKeys`, e as mutações de
ativar/desativar invalidam essa chave como qualquer outra.

Push só existe em contexto seguro (HTTPS ou `localhost`) — por IP da rede
local o aparelho cai em `unsupported`. Para testar no celular, use um túnel
HTTPS — de preferência o Tailscale Funnel (`tailscale funnel --bg 5173`), que
tem endereço fixo (`https://<máquina>.<rede>.ts.net`) e por isso pode ficar
cadastrado no Google Console e no app instalado; o túnel rápido do Cloudflare
(`cloudflared tunnel --url http://localhost:5173`) muda de endereço a cada
execução. Os dois domínios já estão liberados em `server.allowedHosts`. No iPhone o push só aparece com o app
adicionado à tela de início (status `needs-install` antes disso).

### O dono da inscrição é a sessão, não o front

`pushService.enable()`/`syncSubscription()` mandam só a inscrição do
navegador (`subscription.toJSON()`); o backend amarra ao usuário logado
pelo cookie. Nada de nome/id no payload. Consequências:

- **Logout desinscreve o aparelho:** o caso de uso de logout chama
  `await pushService.disable().catch(() => {})` **antes** de derrubar a
  sessão. `disable()` desfaz a inscrição do navegador e engole a falha do
  aviso ao backend: com a inscrição do navegador desfeita o endpoint morre,
  o serviço de push passa a dar 410 e o servidor apaga o registro no
  próximo envio. Como `/push/unsubscribe` também é público, a ordem/estado
  da sessão nunca deixa o aparelho recebendo avisos da conta que saiu.
- **Troca de conta no aparelho:** `useSyncPushSubscription(me?.id)`,
  montado onde a sessão é conhecida (o `Layout`), reenvia a inscrição já
  existente só quando o usuário logado não é o último dono gravado no
  aparelho (`7futevolei:push-subscription-owner` no `localStorage`) — no
  carregamento comum não há chamada de rede. O backend reatribui o
  aparelho porque o endpoint e as chaves batem.
- **Endpoint recusado (409):** se o backend recusar uma inscrição já
  existente no navegador (mesmo endpoint, chaves diferentes),
  `enable()` desfaz a inscrição local e cria uma nova, uma vez.

### Onde as notificações aparecem na tela

- **`PushNotificationsControl`** (global, sem props): ativar/desativar,
  ou a instrução de instalar no iPhone, ou o aviso de bloqueado. Fica no
  card de notificações do `/perfil`.
- **`PushNotificationsInvite`** (local da `PublicPage`): convite
  contextual **só no card cuja inscrição acabou de dar certo** — o
  `StudentTimeSlotCard` liga um estado (`showPushInvite`) no
  `onSuccess` da inscrição e desliga ao cancelar; não aparece nos outros
  cards em que o aluno já estava inscrito.
  Só aparece com status `disabled` (ou `needs-install`, mostrando a
  instrução de instalar) e enquanto o aparelho não decidiu: ativar ou
  "Agora não" grava `7futevolei:push-invite-dismissed` no `localStorage`
  (`pushService.dismissInvite`) e ele não volta. A flag é lida por uma
  query (`useGetPushInviteDismissed`), não `useState`, pra dispensar um
  convite esconder todos os que estiverem na tela.
- **`PushInstallInstructions`** (global): o texto "adicione à tela de
  início", compartilhado pelos dois acima.
