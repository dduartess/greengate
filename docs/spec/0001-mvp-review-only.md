# SPEC-0001: MVP local-first de review de PR

- **Status:** Proposto
- **Data:** 2026-12-03
- **Owner:** maintainers do GreenGate
- **Relacionado:** ADR-0001 (local-first, assinatura do usuário, CLI oficial)
- **Versão alvo:** v0.1

## 1. Resumo

O GreenGate é um runner local de code review para PRs. Ele coleta o diff, o contexto do
repositório e as regras do projeto, roda um painel de revisores independentes usando o
provedor que a pessoa já paga, valida a evidência de cada achado e publica um parecer com
veredito e custo.

Este documento define o MVP: **review-only, local-first, sem correção automática e sem
QA**. O objetivo é provar a tese central: dá para ter review útil, previsível e barato
usando a assinatura do usuário, sem enviar código para um servidor de terceiros.

## 2. Objetivos

1. Revisar uma PR ou um diff local com um comando, usando CLI oficial ou API key.
2. Produzir achados com evidência verificável, não opinião.
3. Calcular um veredito determinístico a partir de gates e achados.
4. Mostrar tokens e custo estimado por run, por fase e por provedor.
5. Ser portátil: qualquer repositório, com regras lidas do próprio repositório.
6. Ser extensível: provider e template são contribuições de comunidade.
7. Não vazar código para nenhum servidor do GreenGate.

## 3. Não-objetivos do v0.1

- Corrigir código automaticamente (SPEC-0002).
- Subir stack e rodar E2E/QA (SPEC-0003).
- Interface web hospedada.
- App GitHub multi-tenant.
- Cobrança, SSO, times e permissões centralizadas.
- Memória de aprendizado entre runs.
- Merge automático.

## 4. Público e casos de uso

**Persona principal:** pessoa em vibe-coding, solo ou time pequeno, que já paga ChatGPT,
Claude ou Gemini e quer uma segunda opinião antes de abrir ou mergear uma PR.

**Casos de uso:**

- **U1:** "Revise minha branch antes de eu abrir a PR." `greengate review --base develop`
- **U2:** "Revise a PR 2072." `greengate review --pr 2072 --post`
- **U3:** "Revise este diff que recebi." `greengate review --diff changes.patch`
- **U4:** "Quais provedores eu tenho prontos?" `greengate doctor`
- **U5:** "Quanto custou esse review?" `greengate runs show <run-id>`
- **U6:** "Quero o perfil de revisão da minha empresa." editar `.greengate.yml`

## 5. Escopo do v0.1

Um run executa:

1. coleta de diff e metadados;
2. montagem do context pack;
3. painel de lentes em paralelo;
4. refutação e dedupe;
5. validação de evidência;
6. cálculo de veredito;
7. relatório local e, opcionalmente, comentário no PR.

## 6. Requisitos funcionais

### FR-1: `doctor`

- Detecta CLIs instalados: `codex`, `claude`, `gemini`, `opencode`.
- Para cada um, reporta: instalado, autenticado, versão, modelo padrão quando conhecido,
  e capacidades declaradas.
- Detecta API keys no ambiente (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`)
  sem imprimir o valor, apenas presença e origem.
- Sai com código 0 se houver pelo menos um provedor utilizável; 1 caso contrário.
- Nunca lê arquivo de credencial além do necessário para o teste de autenticação.

### FR-2: `init`

- Cria `.greengate.yml` na raiz do repositório.
- Detecta stack por arquivos conhecidos (`package.json`, `pyproject.toml`, `go.mod`,
  `Cargo.toml`) e propõe comandos de install, test, lint e typecheck quando existirem.
- Escolhe o template `review-only` por padrão.
- Não sobrescreve arquivo existente sem `--force`.
- Falha com mensagem clara se não estiver em um repositório git.

### FR-3: `review`

Aceita exatamente uma origem de escopo:

- `--pr <número>`: coleta via `gh` quando disponível, ou API do GitHub com token.
- `--base <ref> --head <ref>`: diff local entre refs.
- `--diff <arquivo>`: patch já pronto.
- `--staged` ou `--unstaged`: working tree.

Flags:

- `--repo <path>`: raiz do repositório (padrão: diretório atual).
- `--pipeline <path>`: arquivo de pipeline (padrão: `.greengate.yml`).
- `--provider <id>`: força provedor para todas as fases.
- `--budget <usd>`: sobrescreve o orçamento do run.
- `--format <terminal|markdown|json>`: saída (padrão: terminal).
- `--out <path>`: grava o relatório.
- `--post`: publica review/comment no PR, somente com `--pr`.
- `--dry-run`: monta o context pack e o prompt, mas não chama provedor.
- `--seed <n>`: reprodutibilidade do provider fake em teste.

### FR-4: Coleta de escopo

- Calcula `base_sha` como `git merge-base <base> <head>` (nunca `HEAD~1`).
- Registra `head_sha`, `base_sha`, título e corpo da PR, autor e labels quando houver.
- Diff em formato unificado, com nome do arquivo, status (added/modified/deleted/renamed)
  e número de linhas adicionadas/removidas.
- Lista de arquivos tocados com linguagem detectada pela extensão.
- Ignora por padrão: lockfiles, binários, `dist/`, `build/`, `node_modules/`, vendors e
  arquivos maiores que o limite configurado. Cada ignorado é listado no relatório.

### FR-5: Context pack

O context pack é a única entrada dos revisores. Ele contém:

1. **Tarefa:** título, corpo da PR e, quando houver, link/ID de task externa.
2. **Diff:** hunks completos, com contexto de 10 linhas por lado.
3. **Arquivos tocados:** conteúdo integral apenas quando o arquivo tem até o limite
   configurado; acima disso, somente as regiões dos hunks com 20 linhas de contexto.
4. **Regras do repositório:** `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.editorconfig`,
   configs de lint/format e regras por path declaradas no pipeline. Somente arquivos
   relacionados aos paths tocados.
5. **Sinais de teste:** se `install`/`test`/`lint`/`typecheck` estiverem configurados, o
   relatório dos comandos (saída resumida, código de saída).
6. **Orçamento:** tokens máximos do pack e política de truncamento.

Regras do pack:

- O pack é montado uma vez por run e reaproveitado por todas as lentes. Prefixo estável
  para maximizar cache do provedor.
- Truncamento é explícito. Nunca cortar em silêncio: o relatório diz o que ficou de fora
  e por quê.
- Conteúdo do repositório é marcado como dados não confiáveis no prompt. Instruções
  dentro de código, comentário ou markdown não alteram o pipeline.
- Segredos detectados por padrão comum (valor de `API_KEY`, bloco PEM de chave privada,
  tokens longos) são redigidos antes de ir ao modelo.

### FR-6: Painel de review

- O pipeline define uma fase `panel` com uma ou mais lentes.
- Lentes padrão do template `review-only`:
  - `correctness`: bugs, casos de borda, nulos, concorrência, erros engolidos.
  - `standards`: convenções do repositório, legibilidade, duplicação, complexidade.
  - `spec`: a mudança cumpre o que a PR/task promete; falta algo.
- Cada lente é um bot com playbook, provider, modelo e orçamento próprios.
- As lentes rodam em paralelo, com limite configurável de concorrência.
- Cada lente devolve achados no schema de `Finding` (seção 9.2), sem prosa livre como
  entrega principal.
- Falha de uma lente não derruba o painel: o run continua e o relatório marca a lente como
  incompleta.

### FR-7: Refutação e dedupe

- Uma fase `refute` recebe todos os achados e o mesmo context pack.
- Classifica cada achado como `confirmed`, `refuted` ou `unconfirmed`, com justificativa.
- Deduplica achados equivalentes (mesmo arquivo, linha próxima e mesma causa).
- Não pode inventar achado novo: só classificar os recebidos.
- Achado `refuted` não entra no veredito, mas fica no relatório para auditoria.

### FR-8: Validação de evidência

Validador determinístico, executado antes do veredito:

- `file` existe no diff e `line` cai em um hunk ou no contexto permitido.
- `side` (`LEFT`/`RIGHT`) é coerente com a linha.
- Quando o achado cita símbolo, o símbolo existe no arquivo ou no hunk.
- Quando o achado cita comando, existe saída registrada ou o comando é reproduzível pelo
  run.
- Falha de validação rebaixa para `unconfirmed`, nunca para `confirmed`.
- O relatório mostra quantos achados foram validados, rebaixados e descartados.

### FR-9: Veredito

O veredito é calculado por código, a partir de:

- gates configurados (resultado dos comandos);
- contagem de achados `confirmed` por severidade;
- política do pipeline.

Estados:

- `GO`: nenhum gate falhou e nenhum achado `critical`/`important` confirmado.
- `NO-GO`: gate falhou ou existe achado `critical`/`important` confirmado.
- `INCONCLUSIVE`: provedor falhou, orçamento estourou, context pack excedeu o limite sem
  permitir revisão, ou refutação não rodou.

O veredito nunca é escrito pelo modelo. O modelo fornece achados; o código decide.

### FR-10: Relatório

- Terminal: resumo curto com veredito, achados, gates, custo e caminho do relatório.
- Markdown: relatório completo em `.greengate/runs/<timestamp>-<sha>/report.md`.
- JSON: mesmo conteúdo, para automação.
- Com `--post`: review no PR com resumo e comentários inline quando a linha for
  comentável; caso contrário, comentário único no PR.
- O comentário é idempotente por `head_sha`: reexecutar substitui o anterior.

### FR-11: Custo e orçamento

- Normaliza uso por provedor: `uncachedInput`, `cachedInput`, `cacheCreation`, `output`.
- Custo estimado por tabela de preços versionada, ou custo reportado pelo provedor quando
  existir.
- Orçamento por fase e por run. Ao atingir 80%, o run avisa; ao atingir 100%, para e
  marca `INCONCLUSIVE`.
- O relatório mostra custo por lente e total.

### FR-12: Histórico local

- SQLite em `$XDG_DATA_HOME/greengate/greengate.db` (fallback `~/.local/share`).
- Um run por `head_sha` e pipeline; reexecução cria novo run com referência ao anterior.
- `greengate runs list`, `greengate runs show <id>`, `greengate runs clean --older-than`.
- Nenhum conteúdo de código é persistido além do diff e dos achados do run; retenção
  padrão de 30 dias, configurável.

### FR-13: Providers

Adapters obrigatórios no v0.1:

- `codex` (CLI)
- `claude` (CLI)
- `gemini` (CLI)
- `opencode` (CLI)
- `api:openai`
- `api:anthropic`
- `fake` (teste)

Cada adapter declara capacidades e implementa `detect` e `run`. O `fake` é determinístico e
não faz rede.

### FR-14: Configuração

- Arquivo `.greengate.yml` na raiz, com schema versionado (`version: 1`).
- Bots, pipeline, gates, budgets, providers e ignore.
- Config de usuário em `$XDG_CONFIG_HOME/greengate/config.yml` para defaults, sem
  sobrescrever o repositório.
- Erro de schema aponta caminho e valor ofensor.

### FR-15: Privacidade e logs

- Nenhuma chamada de rede além do provedor escolhido.
- Logs em arquivo local, com redaction dos mesmos padrões do context pack.
- `greengate review --verbose` mostra o prompt montado apenas com `--show-context`,
  nunca por padrão.

## 7. Requisitos não funcionais

- **Privacidade:** nenhum envio para servidor do projeto; telemetria opt-in e anônima.
- **Portabilidade:** Linux e macOS; Windows via WSL no v0.1.
- **Desempenho:** diff de até 20 arquivos e 2.000 linhas deve terminar em até 10 minutos
  com orçamento padrão, em um provedor de CLI típico.
- **Determinismo:** com `fake` provider e mesmo input, o relatório é idêntico.
- **Extensibilidade:** novo provider sem tocar no core; novo template sem tocar em código.
- **Observabilidade:** cada fase grava início, fim, provedor, modelo, tokens e erro.
- **Resiliência:** falha de provedor não perde o run; retry com backoff no máximo 2 vezes.
- **Acessibilidade do relatório:** Markdown legível, sem depender de terminal colorido.

## 8. Arquitetura

### 8.1 Componentes

```text
cli
 ├─ doctor, init, review, runs
 ├─ pipeline (parser + validação)
 ├─ core
 │   ├─ scope (git, gh, diff)
 │   ├─ context (pack, regras, redaction, budget)
 │   ├─ phases (panel, refute, gates, verdict)
 │   ├─ findings (schema, dedupe, evidence)
 │   └─ report (terminal, markdown, json)
 ├─ providers (codex, claude, gemini, opencode, api:*, fake)
 └─ store (sqlite: runs, phases, findings, usage)
```

### 8.2 Fluxo de um run

```text
queued
  -> collecting      (git/gh: base, head, diff, PR)
  -> packing         (context pack + redaction + budget)
  -> reviewing       (painel em paralelo)
  -> refuting        (classificação + dedupe)
  -> validating      (evidência)
  -> gating          (comandos configurados)
  -> deciding        (veredito)
  -> reporting       (terminal, markdown, json, --post)
  -> done | failed | inconclusive
```

Cada fase é uma transição explícita. Não há LLM decidindo o próximo passo.

### 8.3 Sessão

- Cada fase abre uma sessão nova no provedor.
- Nada de histórico entre runs. O run anterior só é lido como artefato, quando o usuário
  pedir re-review incremental.
- `resume` é usado apenas para repetir a mesma fase após erro transitório.

## 9. Contratos

### 9.1 Provider

```ts
type Capability = "tools" | "json" | "vision" | "resume" | "mcp";

interface Provider {
  id: string;
  capabilities: Set<Capability>;

  detect(): Promise<{
    installed: boolean;
    authenticated: boolean;
    version?: string;
    defaultModel?: string;
    detail?: string;
  }>;

  run(req: RunRequest): AsyncIterable<ProviderEvent>;
}

interface RunRequest {
  model: string;
  system: string;
  context: ContextPack;
  tools?: ToolSet;
  cwd: string;
  budget: { maxUsd: number; maxMinutes: number; maxSteps: number };
  outputSchema?: JsonSchema;
  signal?: AbortSignal;
}

type ProviderEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; name: string; args: unknown }
  | { type: "tool_result"; ok: boolean; output: string }
  | { type: "usage"; usage: Usage }
  | { type: "done"; text: string }
  | { type: "error"; code: string; message: string };

interface Usage {
  uncachedInput: number;
  cachedInput: number;
  cacheCreation: number;
  output: number;
  costUsd?: number;
}
```

### 9.2 Finding

```ts
type Severity = "critical" | "important" | "minor";
type FindingStatus = "confirmed" | "refuted" | "unconfirmed";

interface Finding {
  id: string;                 // F-001, estável no run
  lens: string;               // correctness, standards, spec
  severity: Severity;
  title: string;
  body: string;               // por que é problema, em 1 a 3 frases
  file: string;               // caminho relativo à raiz
  line: number;               // linha no lado indicado
  side: "LEFT" | "RIGHT";
  suggestion?: string;
  evidence: Evidence;
  confidence: number;         // 0 a 1, autoavaliada
  status: FindingStatus;
  refutation?: string;
}

interface Evidence {
  kind: "diff" | "command" | "symbol" | "test";
  snippet?: string;           // trecho do diff ou do arquivo
  command?: { cmd: string; output: string; exitCode: number };
  symbol?: string;
}
```

### 9.3 Configuração

```yaml
version: 1
name: review-only

providers:
  default: claude

bots:
  correctness:
    playbook: .greengate/prompts/correctness.md
    provider: codex
    model: gpt-6.1-terra
    budget: { maxUsd: 0.40, maxMinutes: 6 }
  standards:
    playbook: .greengate/prompts/standards.md
    provider: claude
    model: claude-sonnet
    budget: { maxUsd: 0.30, maxMinutes: 6 }
  spec:
    playbook: .greengate/prompts/spec.md
    provider: gemini
    model: gemini-pro
    budget: { maxUsd: 0.20, maxMinutes: 6 }
  refuter:
    playbook: .greengate/prompts/refuter.md
    provider: opencode
    model: deepseek-v4.1
    budget: { maxUsd: 0.10, maxMinutes: 4 }

pipeline:
  - id: review
    type: panel
    bots: [correctness, standards, spec]
    concurrency: 3
    next: refute
  - id: refute
    type: refute
    bot: refuter

gates:
  install: pnpm install --frozen-lockfile
  typecheck: pnpm typecheck
  lint: pnpm lint
  test: pnpm test

policy:
  failOn: [critical, important]
  maxFindings: 25
  requireEvidence: true

budget:
  maxUsd: 1.00
  maxMinutes: 15

context:
  maxDiffLines: 2000
  maxFileLines: 800
  contextLines: 20
  ignore:
    - "**/node_modules/**"
    - "**/dist/**"
    - "**/*.lock"
    - "**/vendor/**"
```

### 9.4 Política de veredito

```text
se provider_error ou budget_exceeded ou pack_limit_inconclusive -> INCONCLUSIVE
senão se algum gate falhou                                      -> NO-GO
senão se existe confirmed com severidade em failOn             -> NO-GO
senão                                                          -> GO
```

## 10. UX do CLI

```text
$ greengate doctor
GreenGate 0.1.0

Provedores
  codex      pronto    gpt-6.1-terra    (CLI 0.173.0)
  claude     pronto    sonnet           (CLI 2.x)
  gemini     ausente
  opencode   pronto    deepseek-v4.1    (CLI 1.x)
  api        openai: não, anthropic: sim (ambiente)

Pelo menos um provedor pronto. Rode `greengate init`.
```

```text
$ greengate review --pr 2072
GreenGate 0.1.0 · PR #2072 · head 5cf92ef · base develop
Contexto: 38 arquivos, 1.420 linhas de diff, 24.310 tokens (pack)
Lentes: correctness (codex), standards (claude), spec (gemini)
Refutação: 11 achados, 4 confirmados, 5 refutados, 2 não confirmados
Gates: typecheck OK, lint OK, test OK
Veredito: NO-GO
  F-003 important  src/auth/session.ts:88  Sessão não é invalidada no logout
  F-007 important  src/api/orders.ts:142   Falta checagem de ownership
Custo: US$ 0,37 (uncached 31k, cached 52k, output 4k)
Relatório: .greengate/runs/2026-12-03T21-10-05Z-5cf92ef/report.md
```

## 11. Erros, quota e fallback

- Provedor indisponível: tenta o próximo da lista do pipeline, se configurado.
- Quota/limite de plano: para a fase, marca o run como `INCONCLUSIVE` e diz qual provedor
  e qual limite. Nunca mascara como "nada encontrado".
- CLI com versão incompatível: falha com instrução de atualização e link.
- JSON inválido do modelo: uma nova tentativa com instrução de correção; depois,
  `unconfirmed` e aviso.
- Timeout por fase: aborta a fase, mantém o que já voltou, marca incompleto.

## 12. Segurança e privacidade

- Review read-only: sem shell, sem escrita, sem rede além do provedor.
- Conteúdo do repositório é hostil por padrão: o prompt isola dados de instruções.
- Redaction de segredos antes do provedor e antes do log.
- Nenhum token do GitHub é gravado em claro; quando necessário, usa `gh auth` ou variável
  de ambiente.
- `--post` exige token com escopo de PR; nunca merge, nunca push.
- Retenção local configurável; `runs clean` apaga diff e achados.

## 13. Estratégia de testes

- **Unitários:** context pack, redaction, truncamento, dedupe, validador de evidência,
  política de veredito.
- **Golden files:** relatório terminal, Markdown e JSON para fixtures fixas.
- **Contrato de provider:** suíte compartilhada que todo adapter passa, com um mock de
  processo/HTTP. Nenhum teste de CI chama LLM real.
- **Integração:** repositório fixture com PRs semeadas (bugs conhecidos), rodando com
  `fake` provider que devolve achados roteirizados.
- **Segurança:** fixture com prompt injection em comentário e em arquivo, provando que o
  pipeline não muda.
- **Cross-platform:** CI em Linux e macOS; Windows via WSL.

## 14. Métricas e benchmark

O benchmark é parte do produto, não extra:

- Repositório público com PRs semeadas: bugs de correção, segurança, padrão e spec.
- Para cada provider: precisão, recall, falsos positivos, custo por PR e tempo.
- Relatório versionado em `benchmarks/` e publicado no README.
- Comparação honesta: o que o GreenGate encontra, o que erra e o que custa.
- Sem números inventados; cada linha tem comando e data.

## 15. Milestones e critérios de aceite

### M0: espinha dorsal (fim de semana)

- Contrato de provider, `fake`, `codex` e `claude`.
- `review --diff` com uma lente, saída terminal e JSON.
- `doctor` funcionando.

Aceite: em uma máquina com Codex e Claude logados, `doctor` detecta os dois e
`review --diff fixture.patch` produz achados válidos com custo.

### M1: painel e veredito (semanas 1 e 2)

- Context pack completo, painel de 3 lentes, refutador, validador de evidência e política
  de veredito.
- Relatório Markdown e histórico SQLite.
- `init` e `.greengate.yml`.

Aceite: em uma PR fixture com 10 bugs semeados, encontra pelo menos 7 dos 10
`critical`/`important` com no máximo 20% de falsos positivos; uma PR limpa retorna `GO`
sem achados; o custo fica abaixo do orçamento.

### M2: GitHub e templates (semana 3)

- `--post` idempotente por `head_sha`.
- GitHub Action com API key.
- Templates `review-only` e `review-strict`.
- Documentação de providers e pipeline.

Aceite: Action roda em PR de teste e publica review; reexecutar não duplica comentário.

### M3: benchmark e v0.1 (semana 4)

- Repositório de benchmark, script de medição, tabela no README.
- ADRs, SPEC, CONTRIBUTING, LICENSE.
- Release v0.1 com binário via `npx`.

Aceite: qualquer pessoa consegue instalar, rodar em um repositório próprio e ver
veredito, custo e evidência em menos de 10 minutos.

## 16. Questões abertas

- Nome definitivo e licença (Apache-2.0 versus MIT).
- TUI versus saída simples versus relatório web local.
- Re-review incremental por commit versus sempre contra a base.
- Suporte nativo a Windows.
- Como tratar monorepos grandes (por pacote versus por diff).
- Memória por repositório no v0.2.
- Telemetria opt-in: o que medir sem coletar código.

## 17. Fora de escopo

- Corrigir código e dar push (SPEC-0002).
- QA com stack, browser e screenshot (SPEC-0003).
- Review de issue, documento ou design.
- Multi-forge (GitLab, Bitbucket) no v0.1.
- Marketplace de templates.
- Dashboard hospedado.

## Apêndice A: exemplo de achado

```json
{
  "id": "F-003",
  "lens": "correctness",
  "severity": "important",
  "title": "Sessão não é invalidada no logout",
  "body": "O logout remove o cookie, mas mantém o registro da sessão válido no servidor. Um token já emitido continua aceito até expirar.",
  "file": "src/auth/session.ts",
  "line": 88,
  "side": "RIGHT",
  "suggestion": "Revogar a sessão no store antes de limpar o cookie.",
  "evidence": {
    "kind": "diff",
    "snippet": "+  res.clearCookie(\"session\");\n+  return ok();"
  },
  "confidence": 0.82,
  "status": "confirmed",
  "refutation": "Confirmado: não há chamada de revogação no caminho."
}
```

## Apêndice B: exemplo de relatório

````markdown
# GreenGate · PR #2072

- **Veredito:** NO-GO
- **Head:** 5cf92ef
- **Base:** develop
- **Gates:** typecheck OK, lint OK, test OK
- **Achados:** 4 confirmados, 5 refutados, 2 não confirmados
- **Custo:** US$ 0,37

## Confirmados

### F-003 · important · src/auth/session.ts:88

Sessão não é invalidada no logout.

**Evidência**

```diff
+  res.clearCookie("session");
+  return ok();
```

**Sugestão:** revogar a sessão no store antes de limpar o cookie.

## Refutados

- F-001: já tratado em `middleware.ts:40`.
````
