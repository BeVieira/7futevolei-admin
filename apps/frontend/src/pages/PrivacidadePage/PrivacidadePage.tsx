import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "@components";

// PREENCHER antes de publicar: quem responde legalmente pelos dados
// (controlador, LGPD art. 5º, VI) e o canal para os pedidos dos titulares
// (art. 18). Enquanto estiverem com colchetes, a página mostra o aviso.
const CONTROLLER_NAME = "BERNARDO VIEIRA SANTOS";
const CONTACT = "bernardo.vs245@gmail.com";

// Mantenha igual a `PRIVACY_NOTICE_VERSION` do backend (auth-service.ts): é a
// versão que fica gravada no aceite de cada cadastro. Mudou o texto, mude as
// duas e a data abaixo.
const VERSION = "2026-12";
const UPDATED_AT = "dezembro de 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <div className="flex flex-col gap-2 text-sm leading-relaxed text-muted [&_li]:ml-4 [&_li]:list-disc [&_strong]:font-medium [&_strong]:text-ink">
        {children}
      </div>
    </section>
  );
}

// Política de Privacidade (LGPD, Lei 13.709/2018). Pública: é lida antes de
// criar a conta. O texto descreve o que o sistema de fato faz — se o
// comportamento mudar (novos dados, novos prazos), atualize aqui, na
// `VERSION` e no backend.
export function PrivacidadePage() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Política de Privacidade
        </h1>
        <p className="text-sm text-muted">
          Versão {VERSION} · atualizada em {UPDATED_AT}
        </p>
      </div>

      <Card className="flex flex-col gap-5 p-5">
        <Section title="1. Quem somos">
          <p>
            Esta Política explica como o sistema de inscrição em aulas de
            futevôlei (&quot;7Futevôlei&quot;) trata os dados pessoais de quem o
            usa, em conformidade com a Lei Geral de Proteção de Dados (Lei nº
            13.709/2018 — LGPD).
          </p>
          <p>
            O <strong>controlador</strong> dos dados, responsável pelas decisões
            sobre o tratamento, é <strong>{CONTROLLER_NAME}</strong>. Para falar
            sobre seus dados, use: <strong>{CONTACT}</strong>.
          </p>
        </Section>

        <Section title="2. Quais dados coletamos">
          <p>Coletamos apenas o necessário para o funcionamento do sistema:</p>
          <ul>
            <li>
              <strong>Dados do cadastro:</strong> nome, lado da quadra em que
              você joga e, conforme a forma de entrada, o <strong>celular</strong>{" "}
              e a <strong>senha</strong> (cadastro por celular) ou o{" "}
              <strong>nome, e-mail, foto e identificador da conta Google</strong>{" "}
              (login com o Google). Se você enviar uma foto de perfil, guardamos
              o arquivo da foto.
            </li>
            <li>
              <strong>Dados de uso:</strong> as aulas em que você se inscreveu,
              sua posição e lado, e o status (confirmado ou lista de espera).
            </li>
            <li>
              <strong>Comprovantes de pagamento:</strong> o arquivo que você
              envia, que pode conter dados seus e bancários (nome, valor,
              instituição), e o resultado da conferência feita pela organização.
            </li>
            <li>
              <strong>Dados do aparelho:</strong> se você ativar as
              notificações, o endereço de envio do aviso gerado pelo seu
              navegador, e o registro de sessões de login (para manter você
              conectado e permitir sair).
            </li>
            <li>
              <strong>Aceite desta Política:</strong> a data e a versão aceitas
              no cadastro.
            </li>
          </ul>
          <p>
            Não coletamos dados pessoais sensíveis (como saúde, origem racial
            ou convicção religiosa) nem usamos seus dados para publicidade.
          </p>
        </Section>

        <Section title="3. Para que usamos e em que base legal">
          <ul>
            <li>
              <strong>Criar e manter sua conta, inscrever você nas aulas,
              gerenciar vagas e lista de espera e conferir pagamentos:</strong>{" "}
              execução de contrato ou de procedimentos preliminares a pedido do
              titular (LGPD, art. 7º, V).
            </li>
            <li>
              <strong>Enviar avisos sobre suas inscrições, lista de espera,
              turmas abertas e cobrança por notificação:</strong> seu
              consentimento, dado ao ativar as notificações (art. 7º, I). Você
              pode desativá-las a qualquer momento no perfil.
            </li>
            <li>
              <strong>Segurança da conta e prevenção a fraudes</strong>{" "}
              (bloqueio por tentativas de senha, controle de sessões):
              legítimo interesse (art. 7º, IX) e dever de segurança (art. 46).
            </li>
            <li>
              <strong>Cumprir obrigações legais ou regulatórias</strong>, quando
              houver (art. 7º, II).
            </li>
          </ul>
          <p>
            Seu celular é usado apenas para identificar sua conta e, se
            necessário, para a organização falar com você sobre ela. Não
            enviamos propaganda.
          </p>
        </Section>

        <Section title="4. Como protegemos seus dados">
          <ul>
            <li>
              A <strong>senha nunca é guardada</strong>: guardamos apenas um
              resultado irreversível dela (scrypt, com valor aleatório único
              por senha). Nem a organização consegue vê-la.
            </li>
            <li>
              O <strong>celular e o e-mail</strong> ficam no banco apenas em
              forma de código de verificação (hash com chave secreta) e em
              forma cifrada, usada só para exibição parcial (por exemplo, (11)
              9****-5678).
            </li>
            <li>
              Há bloqueio temporário após tentativas erradas de senha, e as
              comunicações usam conexão segura (HTTPS).
            </li>
            <li>
              O acesso às informações é restrito à organização das aulas
              (administradores).
            </li>
          </ul>
          <p>
            Nenhum sistema é totalmente invulnerável. Se ocorrer um incidente de
            segurança que possa causar risco ou dano relevante, comunicaremos
            você e a Autoridade Nacional de Proteção de Dados (ANPD), na forma
            da lei.
          </p>
        </Section>

        <Section title="5. Com quem compartilhamos">
          <p>
            Não vendemos nem cedemos seus dados. Eles são tratados por
            prestadores que hospedam e operam o sistema, na condição de
            operadores, apenas para essa finalidade:
          </p>
          <ul>
            <li>provedores de hospedagem do site e do servidor;</li>
            <li>provedor de banco de dados e de armazenamento de arquivos (comprovantes);</li>
            <li>Google, para o login com a conta Google (se você o escolher);</li>
            <li>
              serviços de notificação do seu navegador/aparelho (Google, Apple,
              Mozilla ou Microsoft), se você ativar os avisos.
            </li>
          </ul>
          <p>
            Esses prestadores podem armazenar dados em servidores fora do
            Brasil. Nesses casos, a transferência se apoia nas hipóteses da LGPD
            (art. 33), com a exigência de nível adequado de proteção.
          </p>
          <p>
            Os <strong>nomes</strong> dos inscritos de cada aula aparecem na
            lista pública da turma. Comprovantes, celular e e-mail não aparecem
            para outros alunos. Podemos ainda compartilhar dados por ordem
            judicial ou determinação legal.
          </p>
        </Section>

        <Section title="6. Por quanto tempo guardamos">
          <ul>
            <li>
              <strong>Dados da conta</strong> (nome, celular ou e-mail, senha,
              lado): enquanto a conta existir. Você pode excluí-la a qualquer
              momento (item 7).
            </li>
            <li>
              <strong>Comprovantes de pagamento:</strong> apagados cerca de um
              ano depois da aula, ou antes, se você excluir a conta.
            </li>
            <li>
              <strong>Histórico de inscrições em aulas passadas:</strong> mantido
              sem identificação pessoal depois que a conta é excluída, apenas
              como registro de presença.
            </li>
            <li>
              <strong>Sessões de login:</strong> removidas quando vencem ou
              quando você sai ou troca a senha.
            </li>
          </ul>
          <p>
            Podemos guardar dados por mais tempo quando a lei exigir ou para o
            exercício regular de direitos em processos.
          </p>
        </Section>

        <Section title="7. Seus direitos">
          <p>
            Nos termos do art. 18 da LGPD, você pode, a qualquer momento e
            gratuitamente:
          </p>
          <ul>
            <li>confirmar se tratamos seus dados e ter acesso a eles;</li>
            <li>corrigir dados incompletos, inexatos ou desatualizados (o nome e o lado podem ser alterados no seu perfil);</li>
            <li>pedir a anonimização, o bloqueio ou a eliminação de dados desnecessários ou excessivos;</li>
            <li>pedir a portabilidade dos seus dados;</li>
            <li>
              <strong>excluir sua conta:</strong> em <em>Perfil → Excluir minha
              conta</em>. Seus dados pessoais são apagados, suas inscrições
              futuras são canceladas e as aulas passadas ficam como &quot;Conta
              removida&quot;;
            </li>
            <li>obter informação sobre com quem compartilhamos seus dados;</li>
            <li>revogar o consentimento (por exemplo, desativar as notificações) e reclamar à ANPD.</li>
          </ul>
          <p>
            Pedidos que o app não faz sozinho (acesso, portabilidade, correção
            de outros dados) são atendidos pelo canal do item 1, em prazo
            razoável. Se a sua senha for esquecida, a organização pode redefini-la
            e entregar uma senha provisória, que você deve trocar ao entrar.
          </p>
        </Section>

        <Section title="8. Cookies e armazenamento no aparelho">
          <p>
            Usamos apenas o que é <strong>estritamente necessário</strong>:
            cookies de sessão (para manter você conectado e proteger o login) e
            dados locais do navegador (para lembrar a tela de retorno após o
            login e, no caso do administrador, rascunhos). Não usamos cookies de
            publicidade nem de rastreamento de terceiros.
          </p>
        </Section>

        <Section title="9. Crianças e adolescentes">
          <p>
            O cadastro é destinado a maiores de 18 anos. Se você é responsável
            por um menor e acredita que ele criou uma conta, fale com a gente
            pelo canal do item 1 para excluí-la.
          </p>
        </Section>

        <Section title="10. Alterações desta Política">
          <p>
            Podemos atualizar esta Política. A versão e a data ficam no topo da
            página. Mudanças relevantes serão informadas no sistema, e o aceite
            registrado no cadastro corresponde à versão vigente naquele momento.
          </p>
        </Section>
      </Card>

      <p className="text-center text-sm text-muted">
        <Link to="/cadastro" className="text-action text-accent">
          Voltar ao cadastro
        </Link>
      </p>
    </div>
  );
}
