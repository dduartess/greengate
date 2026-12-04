# Segurança

## Como reportar

Abra um **private security advisory** em
`https://github.com/dduartess/greengate/security/advisories/new`.

Não abra issue pública, não cole token, diff confidencial ou dado de cliente. Se o
relatório precisar de um trecho de código, use um exemplo mínimo e fictício.

Inclua:

- versão ou commit;
- sistema operacional e versão do Bun;
- provedor usado, se for o caso;
- passos para reproduzir;
- impacto e o que você espera que aconteça.

## Escopo

- Vazamento de segredo em log, relatório, contexto enviado ao provedor ou histórico Git.
- Execução de comando fora de sandbox ou com credencial do host.
- Injeção de prompt que altere o pipeline, o veredito ou as permissões.
- Provider que ignora orçamento ou permite acesso a arquivo fora do repositório.
- Falha de escrita no PR: comentário em PR errada, push indevido, merge automático.

## Fora de escopo

- Alucinação de review sem impacto de segurança. É qualidade, não vulnerabilidade.
- Limite de plano ou quota do provedor.
- Ataque que exige controle da máquina do usuário ou do provedor.

## Versões suportadas

Pré-alfa. Só o `main` recebe correção. Quando houver release, a tabela entra aqui.

## Compromisso

Resposta em até 7 dias. Correção de falha crítica tem prioridade sobre qualquer feature.
