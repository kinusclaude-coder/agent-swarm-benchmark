# Fluxo local

O fluxo local e a base de continuidade. Ele usa o mesmo pacote CRG, ledger e criterios de aceite das lanes cloud, mas nao envia codigo para fora e nao depende de cota de assinatura.

## Pipeline local padrao

```text
CRG + ledger
  -> Qwen 35B: explorar, triar, localizar simbolos e propor plano curto
  -> Coder 30B: implementar tarefa mecanica/limitada
  -> testes reais
  -> GPT-OSS: revisar risco, corrigir falha dificil ou implementar tarefa critica
  -> testes + diff + evidencia
```

Para tarefa critica, pule o Coder 30B e envie diretamente para GPT-OSS. Para reparo que falhou duas vezes, carregue Coder Next como tentativa diferente e devolva para GPT-OSS se ainda falhar.

## Papeis

| Modelo | Papel local | Nunca usar sozinho para |
| --- | --- | --- |
| Qwen 35B | Explorer rapido, logs, plano e triagem | aprovar mudanca critica |
| Qwen Coder 30B | boilerplate, fixture, refactor mecanico e teste | decidir contrato ambiguo ou revisar a si proprio |
| Qwen Coder Next | reparo alternativo apos duas falhas | worker padrao ou residente em memoria |
| GPT-OSS-120B | lider tecnico, codigo critico, debugging e revisao | rodar como worker barato de rotina |
| Nomic Embed | embeddings para RAG/contexto | geracao ou revisao de codigo |

Gemma permanece fora do fluxo.

## Politica de memoria

1. Mantenha Nomic Embed carregado quando o indice local estiver em uso; seu custo e pequeno.
2. No trabalho rotineiro, carregue Qwen 35B **ou** Coder 30B, conforme a tarefa.
3. Antes de carregar GPT-OSS, descarregue o worker local. GPT-OSS e o slot pesado de alta qualidade.
4. Coder Next e carregado somente apos duas falhas relacionadas; descarregue-o ao encerrar o reparo.
5. Nao mantenha todos os modelos por comodidade. CRG e ledger preservam continuidade melhor que RAM ocupada.

## Regras de verificacao

- Quem implementa nao aprova a propria mudanca critica.
- Coder/Qwen escreveu: GPT-OSS revisa se o risco for medio/alto; testes sao obrigatorios sempre.
- GPT-OSS escreveu: testes e diff sao obrigatorios; se cloud estiver disponivel, GLM ou Claude pode fazer segunda opiniao.
- Sem cloud: testes, CRG blast radius e uma segunda leitura Qwen/Coder substituem a segunda opiniao, com risco registrado.

## Quando selecionar local

Escolha o fluxo local quando houver segredo, dado sensivel, indisponibilidade de cloud, limite de GLM/Claude/Codex ou quando a tarefa for pequena o suficiente para que carga cloud custe mais que o trabalho.
