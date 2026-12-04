# Gates

Tudo que protege o repositório está aqui. O mesmo gate roda local e em CI; o CI é a
autoridade final.

## Comandos

```sh
bun install              # instala dependências e configura os hooks
bun run verify           # roda todos os gates locais
bun run lint             # Biome
bun run format:check     # formatação
bun run typecheck        # TypeScript
bun run test             # testes
bun run build            # build dos pacotes
bun run docs:check       # documentação por mudança
bun run secrets:check    # varredura de segredos
bun run architecture:check
```

## O que cada gate protege

| Gate | Protege | Onde |
| --- | --- | --- |
| `architecture` | fronteira entre pacotes e imports internos | `scripts/check-architecture.ts` |
| `docs` | documentação obrigatória em mudança de código | `scripts/check-docs.ts` |
| `secrets` | token, chave privada e chave de API no repositório | `scripts/check-secrets.ts` + gitleaks |
| `lint` | regras e consistência do código | Biome |
| `format` | formatação | Biome |
| `typecheck` | tipos | `tsc --noEmit` |
| `test` | comportamento | `bun test` |
| `build` | empacotamento | `bun run build` |
| `commits` | Conventional Commits | commitlint |
| `dependency-review` | dependência vulnerável ou licença incompatível | GitHub |
| `codeql` | padrão de código inseguro | GitHub |

## Documentação obrigatória

Mudou código, muda documentação. O gate considera código:

- `packages/*/src/**`
- `apps/*/src/**` (quando existir)
- `templates/**`
- `scripts/**`
- `.github/workflows/**`
- `package.json`, `tsconfig.json`, `biome.json`, `commitlint.config.mjs`

Considera documentação: `docs/**/*.md`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md` e
`CODE_OF_CONDUCT.md`. Teste e fixture não contam como código.

Se a mudança não tem impacto documental, declare na mensagem do commit ou no corpo da PR:

```text
Docs-Impact: none
```

A dispensa é explícita. O gate nunca aceita omissão.

## Local

O `bun install` configura `core.hooksPath` para `.githooks`:

- `pre-commit`: segredos nos arquivos staged, documentação no mesmo commit e Biome.
- `commit-msg`: Conventional Commits.
- `pre-push`: `typecheck` e `test`.

`git commit --no-verify` e `git push --no-verify` funcionam, mas o CI vai reprovar. Use
apenas em emergência e diga por quê no PR.

## CI

| Workflow | Jobs | Quando |
| --- | --- | --- |
| `ci.yml` | `quality`, `docs`, `commits`, `architecture` | push em `main` e PR |
| `security.yml` | `gitleaks`, `secrets`, `dependency-review` | push, PR e semanal |
| `codeql.yml` | `analyze` | push, PR e semanal |
| `scorecard.yml` | `scorecard` | semanal e push em `main` |

## Se um gate falhar

- `docs`: atualize `docs/` ou declare `Docs-Impact: none`.
- `secrets`: remova o segredo, rotacione a credencial e reescreva o histórico se ele já foi
  enviado. O gitleaks não perdoa segredo em commit antigo.
- `architecture`: mova o tipo para `core` ou use a alias pública do pacote.
- `commits`: reescreva a mensagem no padrão `tipo: descrição`.
- `quality`: rode `bun run lint`, `bun run format` e os testes antes de subir.

## Proteção de branch

O script `scripts/setup-branch-protection.sh` aplica os checks obrigatórios em `main`.
Detalhes em [branch-protection.md](../operations/branch-protection.md).

## Dependabot

Atualizações de dependência são agrupadas por minor/patch e major é ignorado. Um PR do
Dependabot não precisa de documentação própria: o CI trata o ator `dependabot[bot]` como
`Docs-Impact: none`. Qualquer outro PR continua obrigado a documentar. O
`dependency-review` é pulado para o Dependabot, porque o token do PR do bot é somente
leitura e o endpoint de diff de dependências responde 403.

## Formatação

O Biome formata e verifica código (`.ts`, `.json`, `.mjs`), não Markdown. Os documentos
seguem o `.editorconfig` e são revisados por leitura, sem formatador automático. Isso evita
que uma atualização minor do Biome reescreva docs e quebre o gate de formato.
