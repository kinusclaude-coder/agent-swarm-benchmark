# Contexto e velocidade

## Fluxo obrigatorio

`tarefa -> CRG: impacto/simbolos/testes -> pacote pequeno -> agente -> diff/testes -> ledger`

O pacote contem objetivo, criterios de aceite, resultado CRG, trechos necessarios, decissoes do ledger e comando de verificacao. Nao contem o repositorio nem conversas inteiras.

Para edicao trivial de arquivo unico, leitura direta pode ser mais rapida que o grafo. Em tarefa multi-arquivo, review, integracao ou PR, CRG vem primeiro.

## Integracao prevista

Instalar CRG somente no repositorio de teste, apos revisar o que a instalacao alterara:

```bash
agent-team/scripts/bootstrap-crg.sh
```

O bootstrap instala o CRG para Codex e OpenCode, constroi o primeiro grafo e corrige um defeito do proprio pacote: o instalador grava os hooks com chamada nua (`code-review-graph update`), mas o binario nao fica no PATH -- so existe via `uvx`. Sem a correcao o hook e pulado em silencio e o grafo envelhece sem ninguem perceber.

Nunca chame `code-review-graph` direto; use `uvx code-review-graph <comando>`. O grafo se mantem sozinho pelo hook `.githooks/post-commit` depois de cada commit. OMO recebe apenas pacote CRG e subtarefas independentes.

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
