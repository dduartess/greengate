# GreenGate

**Nome de trabalho.** Code review e verificação local-first, usando a assinatura de modelo
que você já paga.

> Status: pré-alfa. O harness (workspace, contratos, gates e hooks) está de pé. O motor de
> review está no M0: `doctor` e `review --dry-run` funcionam; painel, evidência e
> publicação no PR vêm nas próximas fases.

## O problema

Em fluxo de vibe-coding, a PR nasce mais rápido do que a revisão consegue acompanhar. As
ferramentas de review existentes são SaaS: usam a chave do fornecedor, cobram por uso e
recebem seu código em um servidor de terceiros. Quem já paga ChatGPT, Claude ou Gemini
acaba pagando duas vezes.

## A proposta

Um runner local que:

1. usa o **CLI oficial** já autenticado na sua máquina (`codex`, `claude`, `gemini`,
   `opencode`) ou uma API key;
2. monta um **context pack** com o diff, as regras do repositório e a task, em vez de
   reenviar histórico de conversa;
3. roda um **painel de revisores independentes** e um refutador;
4. exige **evidência verificável** para cada achado;
5. calcula um **veredito determinístico** a partir de gates e achados.

Nenhum código sai para um servidor do GreenGate. O único destino externo é o provedor que
você escolher.

## Princípios

- **Local-first.** Privacidade por construção, sem multi-tenant.
- **BYO provider.** Você conecta a sua assinatura; nós não revendemos token.
- **Run efêmero, bot é perfil.** Cada fase abre uma sessão nova e a descarta. O que
  atravessa é artefato, nunca conversa.
- **Esteira como código.** O pipeline mora no repositório e roda em qualquer projeto.
- **Veredito é código.** O modelo escreve achados; os gates decidem o resultado.
- **Evidência acima de opinião.** Achado sem prova vira "não confirmado".

## Uso planejado

```sh
npx greengate doctor                  # quais provedores estão prontos
npx greengate init                    # cria .greengate.yml
npx greengate review --base develop   # revisa a branch antes da PR
npx greengate review --pr 123 --post  # revisa e comenta na PR
npx greengate runs show <id>          # veredito, achados e custo
```

## Harness e gates

O harness já protege a base:

- workspace Bun com `packages/core`, `pipeline`, `providers` e `cli`;
- contratos de provider, diff, evidência, achado e veredito;
- schema e parser do `.greengate.yml`, com o template `review-only`;
- CLI com `doctor` e `review --dry-run`;
- gates de arquitetura, documentação, segredos, lint, formato, tipos, testes e build;
- hooks de `pre-commit`, `commit-msg` e `pre-push`;
- CI com CodeQL, gitleaks, dependency review e scorecard.

```sh
bun install              # instala e configura os hooks
bun run verify           # roda todos os gates locais
bun packages/cli/src/index.ts doctor
bun packages/cli/src/index.ts review --diff changes.patch --dry-run
```

## Documentação

- [ADR-0001: local-first, assinatura do usuário e CLI oficial](docs/adr/0001-local-first-byo-cli.md)
- [SPEC-0001: MVP de review-only](docs/spec/0001-mvp-review-only.md)
- [Arquitetura do harness](docs/architecture/harness.md)
- [Gates](docs/contributing/gates.md)
- [Proteção de branch](docs/operations/branch-protection.md)

## Roadmap

| Marco | Entrega |
| --- | --- |
| M0 | contrato de provider, `fake`, Codex e Claude, review de um diff |
| M1 | context pack, painel de 3 lentes, refutação, evidência, veredito |
| M2 | comentário no PR, GitHub Action, templates |
| M3 | benchmark de precisão e custo, v0.1 |
| v0.2 | correção de achados confirmados (SPEC-0002) |
| v0.3 | QA com stack efêmera e browser (SPEC-0003) |

## Contribuindo

Leia [CONTRIBUTING.md](CONTRIBUTING.md). As contribuições naturais são adapters de
provedor, templates de pipeline e fixtures de benchmark. Toda mudança de código exige
documentação no mesmo commit ou PR, e a decisão de licença está aberta no ADR-0001.
