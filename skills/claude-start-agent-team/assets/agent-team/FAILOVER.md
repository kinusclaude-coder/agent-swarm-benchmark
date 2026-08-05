# Substituicoes e recuperacao

Mudar de modelo preserva tarefa, pacote CRG, criterios de aceite e testes. Sem isso, a comparacao nao e valida.

| Caso | Substituto | Acao obrigatoria |
| --- | --- | --- |
| Qwen 35B falha contrato, API ou formato | GPT-OSS | anexar erro/teste e pedir correcao limitada ao contrato |
| Coder 30B falha testes | GPT-OSS | entregar diff + falha; reimplementar se necessario |
| Duas tentativas similares falham | Coder Next | enviar testes e hipoteses ja descartadas |
| Coder Next falha ou risco e alto | GPT-OSS | depurar com reproducer e teste minimo |
| GPT-OSS indisponivel ou RAM pressionada | GLM-5.2 | descarregar modelo pesado; enviar pacote CRG se cloud for permitido |
| GLM atinge limite ou esta lento | Claude Max / Claude Code | continuar a lane Claude ja preparada, com mesmo pacote CRG e worktree isolado; usar DeepSeek depois da avaliacao |
| Claude e GLM ocupados, ou precisa de investigacao barata paralela | DeepSeek V4 Flash API | enviar pacote CRG compacto, limitar ao credito de US$5 e registrar cada execucao |
| DeepSeek falha contrato/qualidade | GLM-5.2 | manter DeepSeek como Explorer/Fixer ate passar harness |
| Cloud proibida | GPT-OSS ou Qwen local | reduzir contexto por CRG + ledger e registrar limite |
| Arquitetura continua ambigua | comando Claude configurado | apresentar opcoes, evidencias e pergunta objetiva; Codex decide |
| Claude atinge limite | GLM + GPT-OSS Council | registrar falta de capacidade antes de mudar de plano |
| Codex sem capacidade ou preservado para marco final | GLM / OMO + GPT-OSS | concluir por testes, diff e segunda revisao; nao bloquear a entrega |
| Todas as lanes cloud indisponiveis, proibidas ou limitadas | fluxo local | Qwen 35B/Coder 30B para tarefa limitada; GPT-OSS para risco e revisao |

## Politica de carga local

1. Dia a dia: Qwen 35B ou Coder 30B.
2. Critico: descarregar o worker e carregar GPT-OSS.
3. Reparo alternativo: descarregar o atual e carregar Coder Next.
4. Fim da tarefa: descarregar o modelo sem uso imediato; CRG e ledger preservam continuidade, nao RAM.
