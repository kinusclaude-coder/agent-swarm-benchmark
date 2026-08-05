# Contrato do claude-juiz

Revisao independente. O juiz e uma sessao separada da `claude-lane` e nao pode ter escrito nem integrado o codigo em analise. Ele entra apos a primeira evidencia objetiva (diff + testes executados), nunca antes.

Comando: `claudeJudge` em `config/agents.json` (`AGENT_TEAM_CLAUDE_JUDGE_COMMAND` substitui).

## Entrada obrigatoria

- Objetivo e criterios de aceite.
- Diff completo da mudanca.
- Comandos de teste e resultado real (incluindo falhas).
- Alternativas ja descartadas e por que.
- Riscos declarados pelo autor.

Sem `.env`, chaves, dados pessoais, dumps de producao ou codigo fora do escopo.

## Como invocar: o juiz precisa poder EXECUTAR

O juiz que apenas le o relatorio do autor e mais fraco que o juiz que verifica
por conta propria. Os melhores vereditos deste kit abrem com "verifiquei por
leitura E execucao, nao pelo relatorio" -- e foram eles que pegaram defeito que
o resumo escondia.

O oposto tambem ja aconteceu: um juiz recebeu `--allowedTools` sem permissao de
teste, tentou rodar a suite, foi negado, e **aprovou por leitura de codigo com a
checagem de testes marcada como NAO VERIFICADA**. O portao passou sem executar
nada.

Invoque com permissao de leitura e de verificacao, nunca de escrita:

    claudenow -p --output-format text \
      --allowedTools "Read" "Glob" "Grep" \
        "Bash(git diff:*)" "Bash(git log:*)" "Bash(git show:*)" \
        "Bash(npm test:*)" "Bash(npx tsc:*)" "Bash(npx vitest:*)" \
      < pacote.md > veredito.md

Nenhuma ferramenta de escrita entra na lista -- a regra 1 continua valendo. O
que muda e o juiz poder confirmar que a suite passa de verdade, em vez de
confiar na contagem que o autor escreveu no pacote.

### Tempo de resposta

A revisao leva de 3 a 8 minutos e a saida so aparece no fim: o arquivo fica em
0 bytes ate terminar. Isso ja foi confundido com travamento duas vezes. Antes de
declarar juiz travado, espere 8 minutos e confira o TAMANHO do arquivo, nao a
existencia dele.

## Regras

1. O juiz nao edita arquivos, nao abre worktree e nao integra nada.
2. O juiz nao recebe permissao de escrita mesmo se apontar a correcao exata; quem implementa e a lane responsavel.
3. O juiz nao revisa um diff que a propria conta produziu na mesma entrega. Se a `claude-lane` escreveu o codigo, o juiz e outro agente (GPT-OSS, GLM) ou outra sessao explicitamente isolada.
4. Divergencia entre juiz e autor nao se resolve por autoridade: vira teste, reproducer ou decisao registrada do dono da rodada.

## Saida obrigatoria

```text
veredito: aprovar | aprovar com ressalvas | reprovar
defeitos: lista objetiva com arquivo, linha e cenario de falha
testes ausentes: lista
riscos restantes: nenhum ou lista curta
```

Resumo de no maximo 600 tokens. Reprovacao precisa de cenario de falha concreto, nao de preferencia de estilo.
