# Politica de capacidade e troca automatica

O `/status` do Codex e a fonte de verdade para a cota semanal restante. A mudanca de modo acontece antes de iniciar uma fase longa, antes de abrir subagentes Codex e depois de um marco relevante.

| Estado Codex | Cota semanal | Acao |
| --- | --- | --- |
| Verde | acima de 20% | Codex pode supervisionar e abrir subagentes pontuais. |
| Amarelo | acima de 10% e ate 20% | Nao abrir novos subagentes Codex. Usar Codex apenas para decisao curta, UX ou revisao de alto valor. |
| Vermelho | 10% ou menos | Codex sai do caminho operacional e fica reservado para emergencia/fechamento. GLM/OMO assume. |

O corte em 10% e deliberado: ele protege uma reserva para uma ultima auditoria, mas a faixa amarela impede chegar la por acidente.

## Escada de raciocinio Codex

1. Comecar em `gpt-5.6-terra` com esforco `low` para roteamento, leitura de handoff e verificacao simples.
2. Subir para `medium` se houver ambiguidade concreta, mais de um modulo afetado ou necessidade de reconciliar agentes.
3. Subir para `high` apenas com teste falho, risco alto, decisao irreversivel ou divergencia entre GLM, Claude e GPT-OSS.
4. Usar `gpt-5.6` com `high`/`xhigh` somente como ultima escalada de julgamento; nunca como padrao.

Nao se aumenta esforco por ansiedade: o gatilho deve ser evidencia tecnica ou falha verificavel.

## Ordem de continuidade

```text
Codex em vermelho ou indisponivel
  -> GLM / OMO conduz o enxame
  -> se GLM atingir limite, ficar lento ou falhar: Claude Max conduz a mesma lane
  -> se Claude tambem estiver limitado: GPT-OSS local assume a tarefa critica
  -> DeepSeek API vira worker paralelo depois de passar o harness
```

Claude Max pode atuar como GLM: Explorer, Fixer, revisao ou implementacao em worktree. A diferenca e apenas de interface/conta: use o comando Claude configurado, pacote CRG, worktree isolado e criterios de aceite identicos. Ele nao recebe transcritos completos do GLM.

DeepSeek V4 Flash API e a terceira lane cloud. Com o credito inicial de US$5, use-o para tarefas paralelas de leitura, impacto, testes, investigacao ou um Fixer de escopo pequeno. Cada chamada deve registrar custo estimado e resultado; ao consumir os US$5, a lane para ate nova autorizacao.

## Limite da automacao

Nesta interface Codex nao possui uma API local para ler o numero do `/status` sozinho. Quando o valor for visivel na conversa ou fornecido pelo usuario, a troca de modo e obrigatoria. Em uma integracao futura, um coletor de status pode preencher esse valor antes de cada rodada.
