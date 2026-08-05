# Ledger do projeto

Atualize este arquivo ao final de cada tarefa relevante. Ele e a memoria curta e verificavel que acompanha os agentes; nao envie o historico inteiro para os modelos.

## Decisoes ativas

- Codex orquestra, seleciona contexto e executa a verificacao final.
- GPT-OSS-120B e o lider tecnico local para tarefas criticas.
- Qwen 35B e o trabalhador rapido local.
- Qwen Coder 30B so entrega codigo com testes obrigatorios.
- GLM-5.2 e a escalada em nuvem para contexto grande.
- `claude-lane` implementa em worktree proprio; `claude-juiz` revisa sem editar. Sao papeis distintos e nunca a mesma sessao na mesma entrega.
- Risco critico exige segunda revisao independente do autor do codigo.
- Cada rodada tem um unico dono em `OWNER.md`; toda troca deixa handoff aqui.
- Gemma esta fora do roteamento.

## Estado atual

- Projeto de avaliacao: ainda nao iniciado.
- Riscos ou bloqueios: nenhum registrado.

## Formato para proximas entradas

### AAAA-MM-DD — tarefa

- Objetivo:
- Decisao:
- Arquivos afetados:
- Testes executados:
- Pendencias e riscos:

## Formato de handoff de dono

Escrito por `node scripts/team.mjs owner set ...`; preencha as duas ultimas linhas a mao.

### AAAA-MM-DDTHH:MM:SSZ — handoff de dono

- Dono anterior:
- Novo dono:
- Modo:
- Worktree:
- Motivo:
- Estado dos testes e do diff:
- Decisoes pendentes:
