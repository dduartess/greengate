# ADR-0001: Local-first, assinatura do usuário e CLI oficial por baixo

- **Status:** Proposto
- **Data:** 2026-12-03
- **Decisores:** maintainers do GreenGate
- **Substitui:** nada
- **Relacionado:** SPEC-0001 (MVP review-only)

## Contexto

Revisar código e garantir que o software realmente funciona ficaram mais caros de fazer
bem justamente quando ficaram mais baratos de gerar. Em fluxos de vibe-coding, a pessoa
produz PRs rápido, muitas vezes sozinha, e não tem uma segunda opinião confiável. As
ferramentas de review existentes resolvem parte disso, mas quase sempre como SaaS que
usa a chave do fornecedor, cobra por uso e recebe o código em um servidor de terceiros.

Ao mesmo tempo, boa parte do público já paga uma assinatura de modelo: ChatGPT, Claude,
Gemini. Essas assinaturas vêm com CLIs oficiais que rodam localmente e já estão
autenticadas na máquina da pessoa. Ignorar isso obriga o usuário a pagar duas vezes.

Três lições de uma esteira multiagente real influenciam esta decisão:

1. **Thread persistente por agente é cara e contaminada.** Reenviar o histórico inteiro a
   cada tarefa aumenta o custo e piora a decisão. Sessão nova por tarefa, com artefato
   entre fases, é o que dá previsibilidade.
2. **O modelo não deve decidir o fluxo.** Quando o LLM orquestra, custo e resultado viram
   uma caixa-preta. Fases e gates precisam ser código; o modelo trabalha dentro da fase.
3. **Review sem evidência é ruído.** Achado sem arquivo, linha e prova é opinião. O
   produto precisa validar a evidência antes de publicar.

Também há restrições práticas: projeto open source, mantenedor solo, sem infraestrutura
para operar, e código de cliente que não pode sair da máquina sem escolha explícita. E há
restrições de fornecedor: login de assinatura de consumidor não funciona em runner
compartilhado, e usar a conta de uma pessoa para servir várias outras viola os termos de
uso na maioria dos casos.

## Decisão

Adotamos cinco decisões que valem para o produto inteiro:

1. **Local-first.** O produto roda na máquina do usuário. Nenhum código, diff ou achado é
   enviado para um servidor do GreenGate. O único destino externo é o provedor de modelo
   que o próprio usuário escolher.
2. **BYO provider.** O usuário conecta a assinatura ou a chave dele. O GreenGate usa o CLI
   oficial já autenticado (`codex`, `claude`, `gemini`, `opencode`) ou uma API key, e nunca
   revende token. Não empacotamos login de terceiro.
3. **Um adapter, vários provedores.** Todo provedor implementa o mesmo contrato e
   normaliza eventos, uso e custo. O produto não conhece a diferença entre CLIs e APIs
   fora da camada de adapter.
4. **Run é efêmero, bot é perfil.** Um run é uma PR mais um head SHA, dividido em fases.
   Cada fase abre uma sessão nova e a descarta ao fim. O que atravessa é artefato
   estruturado, nunca transcript. O bot é configuração: playbook, modelo, ferramentas,
   orçamento e permissões.
5. **Esteira como código, veredito determinístico.** O pipeline mora em um arquivo no
   repositório, versionado e portátil. O modelo escreve achados; o código valida
   evidência, aplica gates e calcula o veredito.

A licença é permissiva, com preferência por Apache-2.0 por causa do grant explícito de
patente. MIT continua aceitável se a simplicidade de adoção pesar mais.

## Consequências

### Positivas

- **Privacidade por construção.** O código vai só para o provedor que o usuário escolher.
  Não existe multi-tenant, não existe vazamento entre clientes, não existe retenção nossa.
- **Custo do usuário, não nosso.** Quem já paga ChatGPT ou Claude usa o que já tem. Quem
  prefere API key paga por token, com orçamento por run.
- **Sem infraestrutura para operar.** Não há fila central, banco central, SSO, cobrança
  nem plantão. O projeto cabe em um mantenedor.
- **Alinhamento com os termos de uso.** O CLI oficial roda com a conta do próprio usuário,
  na máquina dele, e não é contornado.
- **Adoção por comunidade.** Adapters e templates são contribuições naturais, com
  contrato claro e teste de contrato.
- **Currículo e credibilidade.** Um projeto local-first, com benchmark público de
  precisão, custo e tempo, vale mais do que mais um wrapper de LLM.

### Negativas e trade-offs

- **Atrito de setup.** Instalar CLI e autenticar é mais trabalho do que clicar em "sign in"
  em um SaaS. O `doctor` e o `init` existem para reduzir isso a um comando.
- **Quota da assinatura.** Um review consome bastante contexto. O produto precisa de fila,
  backoff e mensagem clara quando o plano bate no limite.
- **Sem telemetria central.** Métricas de uso e benchmark dependem de runs locais e de
  contribuições. A telemetria é opt-in e anônima.
- **Fragmentação de provedores.** Flags, formatos e capacidades mudam. Exige versão
  pinada, teste de contrato e fallback para API.
- **CI precisa de API key.** Assinatura de consumidor não autentica em runner. Quem quer
  automação em PR usa API key ou um runner self-hosted com CLI logado.
- **Windows.** O caminho suportado é WSL no começo; suporte nativo é decisão futura.

### Riscos

| Risco | Mitigação |
| --- | --- |
| CLI quebra ou muda formato | Versão pinada, adapter isolado, teste de contrato, fallback de API |
| Provedor muda termos de uso | Usar apenas CLI oficial com conta do usuário; nunca automatizar login alheio |
| Alucinação de review | Evidência obrigatória, validador determinístico, rótulo "não confirmado" |
| Excesso de comentários | Limite de achados, dedupe, confiança, severidade e opt-in para inline |
| Código não confiável | Fase de review read-only; shell e execução só em container e com confirmação |
| Custo imprevisível | Orçamento por fase, um run por SHA, triagem barata antes do modelo forte |
| Manutenção solo | Escopo estreito, provider fake no CI, templates e "good first issue" |

## Alternativas consideradas

### A. SaaS com as nossas chaves (rejeitada no v1)

Cobrar por review e usar as chaves do GreenGate. Rejeitada por: margem apertada, custo de
infra, risco de abuso, necessidade de multi-tenant e, principalmente, porque foge do
público que já paga assinatura e quer privacidade.

### B. Apenas GitHub Action (rejeitada no v1)

Só automação em CI. Rejeitada porque não usa a assinatura do usuário, exige segredo no CI e
perde o caso principal de quem está codando localmente e quer revisar antes de abrir a PR.

### C. Construir sobre o servidor do OpenBot (rejeitada)

O servidor não é open source; o modelo de thread persistente é justamente o que queremos
evitar; e o produto herdaria uma operação pesada. Reaproveitamos ideias (providers,
normalização de uso, conceito de bots), não a dependência.

### D. Framework genérico de agentes (rejeitada)

Um SDK para montar qualquer agente não é produto e não resolve review. A opinião do
produto é o pipeline de review e QA, com evidência e gates.

### E. Chat multiagente (rejeitada)

Bots conversando entre si é caro, contaminado e imprevisível. O produto é um runner com
fases e artefatos; a interface principal é o parecer, não o chat.

## Conformidade e segurança

- O phase de review é **read-only**: lê o repositório e o diff, não escreve nem executa.
- Conteúdo do repositório é **dado não confiável**: instruções vindas de código, comentário
  ou issue não alteram o pipeline. Só a configuração e o playbook dão ordem.
- Nenhum segredo é lido, logado ou persistido. O que parecer segredo no contexto é
  redigido antes de ir ao modelo e antes de ir ao log.
- Token do GitHub com escopo mínimo (`contents:read`, `pull_requests:write`); nunca merge
  automático; push só em fase explícita e com permissão declarada.
- Telemetria desligada por padrão; quando ligada, é anônima e só com números de uso.

## Notas de implementação

- TypeScript, workspaces, binário via `npx`/`bunx`; sem daemon obrigatório.
- Estado local em SQLite, em `$XDG_DATA_HOME/greengate` (ou equivalente), para runs,
  fases, achados e uso. Nada de servidor.
- Um pacote por responsabilidade: `core`, `providers`, `github`, `pipeline`, `cli`.
- `fake` provider é cidadão de primeira classe: todo teste de CI usa ele, nunca um LLM.
- O adapter declara capacidades (`tools`, `json`, `vision`, `resume`) e falha claro quando
  a fase exige algo que o provedor não tem.

## Decisões futuras

- Nome e licença definitivos.
- Suporte a fix loop e QA com stack efêmera (SPEC-0002 e SPEC-0003).
- Memória e aprendizado por repositório.
- Runner self-hosted para assinatura em automação.
- Suporte nativo a Windows.
- Marketplace de templates e bots.
