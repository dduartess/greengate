# Contribuindo

O projeto está em pré-alfa. O motor de review ainda está no M0, mas o harness já está de
pé e é ele que garante que a base não apodreça.

## Setup

Requisitos: Bun 1.4.3, Git e, para os comandos de PR no futuro, `gh`.

```sh
git clone git@github.com:dduartess/greengate.git
cd greengate
bun install
bun run verify
```

O `bun install` configura os hooks em `.githooks`.

## Fluxo

1. Crie uma branch: `feat/...`, `fix/...`, `docs/...` ou `chore/...`.
2. Escreva o código e os testes.
3. Atualize a documentação no mesmo commit. O gate `docs` exige.
4. Rode os gates locais.
5. Abra um PR com o template, explicando o que muda e como provou.

## Commits

Conventional Commits, em português, no imperativo:

```text
feat(core): adiciona validação de evidência
fix(cli): corrige leitura de diff vazio
docs: documenta o gate de arquitetura
chore: atualiza dependências
```

O `commit-msg` valida o formato. O CI valida de novo.

## Documentação obrigatória

Toda mudança de código traz documentação no mesmo commit ou no mesmo PR. Se não houver
impacto documental, declare na mensagem ou no corpo do PR:

```text
Docs-Impact: none
```

Sem a declaração, o gate falha. A regra vale para `packages/`, `templates/`, `scripts/` e
`.github/workflows/`.

## O que não entra

- Segredo, token, chave privada ou credencial, nem em fixture.
- Código gerado sem o comando que gera.
- Dependência nova sem justificativa no PR.
- `--no-verify` como hábito. Use só em emergência e explique.
- Mudança de arquitetura sem atualizar `docs/architecture/harness.md` ou um ADR.

## Segurança

- O runner é local-first. Nenhum código sai para servidor nosso.
- Conteúdo de repositório é dado não confiável. Prompt de código não vira instrução.
- Review é read-only. Execução de comando só existe em fase posterior e em sandbox.
- Relate vulnerabilidade pelo canal em [SECURITY.md](../SECURITY.md), nunca em issue
  pública.

## Licença

A licença será definida antes do primeiro release, conforme o ADR-0001. Até lá, o código
está público para leitura e revisão, mas não para reutilização sem autorização.
