# Arquitetura do harness

O repositório é um workspace de pacotes pequenos com fronteiras explícitas. O objetivo é
que o motor de review cresça sem virar um monólito e que qualquer contribuição saiba onde
entrar.

## Layout

```text
packages/
  core/        contratos, diff, evidência, veredito. Não depende de ninguém.
  pipeline/    schema e parser do .greengate.yml. Depende de core.
  providers/   adapters de provedor (codex, claude, fake). Depende de core.
  cli/         comandos doctor e review. Depende de core, pipeline e providers.
templates/     pipelines prontos para copiar.
scripts/       gates locais (docs, segredos, arquitetura) e verificação.
docs/          ADRs, specs, gates e operação.
.githooks/     pre-commit, commit-msg e pre-push.
.github/       CI, segurança, dependabot e template de PR.
```

## Fronteiras

| Pacote | Pode importar | Não pode |
| --- | --- | --- |
| `core` | nada | qualquer outro pacote |
| `pipeline` | `core` | `providers`, `cli` |
| `providers` | `core` | `pipeline`, `cli` |
| `cli` | `core`, `pipeline`, `providers` | nada além desses |

Regras adicionais:

- Nenhum pacote importa caminho interno de outro (`../outro/src/...`). Use o alias
  `@greengate/*`.
- Testes ficam fora da checagem de fronteira.
- `scripts/` e `.github/workflows/` são harness: mudam com documentação, não entram nas
  regras de pacote.

O gate `architecture` lê os imports de `packages/*/src/**/*.ts` e falha quando a regra é
violada. A implementação está em `scripts/lib/architecture.ts` e tem teste próprio.

## Modelo de execução

1. Um run é uma PR e um `head_sha`, nunca uma conversa.
2. Cada fase abre uma sessão nova no provedor e a descarta ao fim.
3. O que atravessa entre fases é artefato: diff, `Finding[]`, saída de gate, relatório.
4. O modelo escreve achados; o código valida evidência, aplica gates e calcula o veredito.
5. O provider `fake` é determinístico e sem rede, usado em todo teste de CI.

## Onde cada coisa entra

- **Novo provedor:** `packages/providers/src/<id>.ts` implementando `Provider`, teste de
  contrato em `packages/providers/test/`, e uma linha em `providers/src/index.ts`.
- **Nova fase:** `packages/pipeline/src/schema.ts` e o executor em `packages/core` ou no
  pacote que a fase precisar. O schema precisa continuar compatível com `version: 1`.
- **Novo gate local:** `scripts/` e um passo em `scripts/verify.ts`; documente em
  `docs/contributing/gates.md`.
- **Novo template:** `templates/<nome>/.greengate.yml` e prompts em
  `templates/<nome>/prompts/`.

## Decisões

- [ADR-0001: local-first, assinatura do usuário e CLI oficial](../adr/0001-local-first-byo-cli.md)
- [SPEC-0001: MVP de review-only](../spec/0001-mvp-review-only.md)
