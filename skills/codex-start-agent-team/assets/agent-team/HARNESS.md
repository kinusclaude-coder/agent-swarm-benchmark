# Harness de avaliacao de times

Este harness compara arquiteturas em projeto real, nao "inteligencia" abstrata de modelos.

## Protocolo justo

1. Escolher mudanca media real: 3–10 arquivos, logica + testes + integracao verificavel.
2. Congelar brief, testes de aceite e commit inicial antes da primeira rodada.
3. Criar worktree por time. Nenhum time ve o diff do outro ate encerrar.
4. Usar mesmo pacote CRG inicial e mesma janela de tempo.
5. Registrar custo/limites e a faixa de capacidade do Codex. A 20% de cota, parar subagentes Codex; a 10%, migrar a operacao para GLM/OMO. Teste vermelho elimina a rodada, mesmo que seja rapida.
6. Depois da primeira rodada, pedir opiniao objetiva ao Claude pelo comando configurado; Codex sintetiza, nao delega a decisao.

## Rodadas

| Rodada | Time | Pergunta |
| --- | --- | --- |
| A | Codex + GPT-OSS local | referencia de qualidade e privacidade |
| B | OMO + GLM | medir ganho de enxame pelo comando GLM configurado |
| C | Claude Max direto | medir valor, paralelismo e limites reais do Claude |
| D | Hibrido: GLM e Claude em worktrees separados + DeepSeek Explorer/Tester + GPT-OSS revisor | medir melhor tempo ate verde por custo |

DeepSeek entra na rodada D como Explorer/Tester, com teto total de US$5. Registre cada chamada e pare o uso ao atingir esse teto; ele so sobe para Fixer critico se passar o harness. Codex entra como auditor de baixo consumo quando houver capacidade; GLM e Claude sao as lanes principais do teste.

## Placar por rodada

- Testes de aceite: __ / __
- Testes de regressao: __ / __
- Tempo ate verde: __ min
- Intervencoes humanas: __
- Custo cloud: __
- RAM local maxima: __ GB
- Pacote CRG: __ tokens
- Reversoes/retrabalho: __
- Decisao: manter | ajustar | descartar

Registre tambem se Codex, GLM ou Claude atingirem limite. O time vencedor precisa continuar entregando quando qualquer um desses provedores estiver indisponivel. So reduza Claude Max para Pro depois de tres tarefas representativas; Pro basta se tempo ate verde, intervencao e limites de uso ficarem dentro do limite aceito.
