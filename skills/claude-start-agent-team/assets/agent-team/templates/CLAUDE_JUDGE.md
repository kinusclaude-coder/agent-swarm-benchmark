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
