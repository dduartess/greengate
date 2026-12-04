# Proteção de branch

O repositório usa PR obrigatório em `main`, checks obrigatórios, histórico linear e
proibição de force push e de deletar a branch. O mantenedor pode aplicar com:

```sh
bash scripts/setup-branch-protection.sh dduartess/greengate main
```

O script exige `gh` autenticado com permissão de administração no repositório.

## Checks obrigatórios

- `quality`
- `docs`
- `commits`
- `architecture`
- `gitleaks`
- `secrets`

`dependency-review`, `codeql` e `scorecard` rodam, mas não bloqueiam o merge no começo,
porque dependem de recursos do GitHub e de publicação de resultados. Quando estiverem
estáveis, adicione-os à lista do script.

## Configuração aplicada

- PR obrigatório para `main`.
- 0 aprovações obrigatórias: o projeto é solo no início. Quando houver mais de um
  mantenedor, mude para 1.
- Checks obrigatórios e branch atualizada antes do merge.
- Histórico linear.
- Force push desabilitado.
- Deleção da branch desabilitada.
- Conversa resolvida antes do merge.
- Administradores sujeitos às regras? Não no começo. O script usa `enforce_admins: false`
  para o mantenedor conseguir destravar uma emergência. Isso é um trade-off explícito:
  com um mantenedor só, travar a própria saída custa mais do que protege.

## Fluxo esperado

1. Branch `feat/`, `fix/` ou `docs/` a partir de `main`.
2. Commit em Conventional Commits, com documentação no mesmo commit.
3. PR com o template preenchido, incluindo impacto documental.
4. CI verde e conversa resolvida.
5. Merge pelo botão, sem force push.
