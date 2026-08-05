# Contrato da lane Claude

Use este contrato com `claudenow` em um worktree proprio. Claude e um enxame ativo, nao uma consulta final.

## Entrada obrigatoria

- Objetivo e criterios de aceite:
- Resultado CRG (simbolos, impacto e testes):
- Arquivos permitidos para alteracao:
- Comandos de teste:
- Regra de isolamento: nao tocar arquivos pertencentes a lane GLM.

## Divisao sugerida

- Explorer: mapear fluxo e riscos; nao editar.
- Tester: identificar/implementar testes no worktree Claude.
- Fixer: implementar somente o recorte atribuido.
- Reviewer: revisar o diff da propria lane, procurando contrato, regressao e testes ausentes.

## Saida obrigatoria

- Diff ou lista de arquivos alterados.
- Testes executados e resultado.
- Resumo de no maximo 800 tokens.
- Riscos e conflitos com a lane GLM.

Se outra lane mudar o mesmo arquivo, pare e devolva o conflito; Codex/GLM decide a integracao.
