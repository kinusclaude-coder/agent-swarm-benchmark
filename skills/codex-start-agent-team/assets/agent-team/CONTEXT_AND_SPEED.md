# Contexto e velocidade

## Fluxo obrigatorio

`tarefa -> CRG: impacto/simbolos/testes -> pacote pequeno -> agente -> diff/testes -> ledger`

O pacote contem objetivo, criterios de aceite, resultado CRG, trechos necessarios, decissoes do ledger e comando de verificacao. Nao contem o repositorio nem conversas inteiras.

Para edicao trivial de arquivo unico, leitura direta pode ser mais rapida que o grafo. Em tarefa multi-arquivo, review, integracao ou PR, CRG vem primeiro.

## Integracao prevista

Instalar CRG somente no repositorio de teste, apos revisar o que a instalacao alterara:

```bash
pipx install code-review-graph
code-review-graph install --platform codex
code-review-graph install --platform opencode
code-review-graph build
```

Mantenha o grafo com `code-review-graph update` ou `watch`. OMO recebe apenas pacote CRG e subtarefas independentes.

## Metricas de velocidade

| Metrica | Definicao |
| --- | --- |
| Tempo ate verde | inicio ate todos os testes de aceite passarem |
| Throughput de equipe | subtarefas aceitas por hora, descontando retrabalho |
| Intervencao humana | correcoes de rota, prompt ou patch exigidas |
| Custo cloud | uso/creditos por entrega aceita |
| Pressao local | RAM maxima, cargas e filas |
| Contexto | tokens do pacote CRG versus leitura ingenua |

Tok/s isolado nao decide o vencedor. O vencedor e o melhor tempo ate verde por custo, no nivel de qualidade exigido.
