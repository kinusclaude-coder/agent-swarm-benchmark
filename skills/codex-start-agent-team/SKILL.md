---
name: start-agent-team
description: Inicia o time de agentes (Codex + locais + lanes cloud) em um projeto novo. Valida Git, copia o kit agent-team sem sobrescrever, cria o perfil do projeto, define o dono da rodada, roda os testes do kit e configura o code-review-graph. Use ao comecar um repositorio novo, ao retomar um repo sem agent-team ou quando pedirem para "iniciar o time de agentes".
metadata:
  short-description: Iniciar o time de agentes em um projeto
---

# Iniciar o time de agentes

Coloca o sistema operacional do time em um repositorio e deixa a primeira rodada pronta:
contexto por CRG, dono unico, ledger e criterios de aceite.

## Comando

```bash
~/.codex/skills/start-agent-team/scripts/start_agent_team.sh <caminho-do-repo>
```

Opcoes: `--owner codex|glm-omo|gpt-oss-local|claude`, `--mode qualidade|preservacao|contingencia`,
`--kit <caminho>` (ou `AGENT_TEAM_KIT_SRC`), `--install-missing`, `--no-crg`, `--no-tests`, `--dry-run`.

O script e idempotente: recusa diretorio sem Git, copia o kit apenas onde o arquivo nao existe,
preserva `ledger.md`, `OWNER.md`, `spend.md` e `PROJECT.md` ja preenchidos, define o dono somente
se `OWNER.md` estiver em aberto e registra o handoff no ledger. Comece com `--dry-run` quando o
repo ja tiver `agent-team/`.

## Dependencias

O passo 2 detecta `uv`/`uvx`, `opencode` e `oh-my-opencode-slim`. **Sem `--install-missing` nada e
instalado**: o script so imprime os comandos exatos do que falta.

```bash
curl --proto '=https' --tlsv1.2 -LsSf https://astral.sh/uv/install.sh | sh   # uv + uvx
npm install -g opencode-ai                                                  # OpenCode
npx -y oh-my-opencode-slim@latest install                                   # oh-my-opencode-slim
```

O code-review-graph nao tem instalacao dedicada: roda via
`uvx --from code-review-graph code-review-graph <comando>`, entao basta `uv` presente.

Com `--install-missing` o script instala **somente o que estiver faltando** (uv pelo instalador
oficial da Astral com `--proto '=https' --tlsv1.2`, OpenCode via npm, OMO via npx), adiciona
`~/.local/bin` ao `PATH` da sessao e revalida cada comando ao final; o que continuar ausente vira
aviso e aparece no resumo. `--install-missing --dry-run` apenas lista os comandos que rodaria.
Sem `npm`/`npx` o script avisa e nao tenta instalar Node por conta propria.

Se `uvx` faltar, o CRG e pulado com aviso; instale `uv` e rode `agent-team/scripts/bootstrap-crg.sh`.
Se `node` faltar, testes e dono ficam manuais.

## Depois de rodar

1. Preencher `agent-team/context/PROJECT.md`: objetivo, criterios de aceite verificaveis, risco
   (`baixo|medio|alto|critico`), arquivos proibidos, politica de cloud. O script inicializa
   cloud como **local somente**; liberar nuvem e decisao explicita do projeto.
2. `cd agent-team && node scripts/team.mjs doctor` para conferir LM Studio e comandos configurados.
3. `node scripts/team.mjs route "<tarefa>" --risk <nivel>` — `--risk` e obrigatorio.
4. Montar o pacote antes de delegar: `node scripts/team.mjs packet <tarefa.md> <arquivos...>`.
5. Fechar a tarefa com entrada no `ledger.md` e evidencia (arquivos, testes, resultado, riscos).

## Regras que a skill preserva

- **Posse**: um unico dono por rodada em `context/OWNER.md`; so o dono integra; troca exige handoff
  no ledger via `team.mjs owner set`. Lanes (Claude, GLM, DeepSeek, locais) nunca viram donas.
  Se uma lane rotear, delegar, carregar modelo, integrar entrega ou escrever a memoria do time,
  a rodada esta corrompida: retome a posse e valide ou desfaca o que ela gravou. Uma lane que so
  tem duvida sobre o proprio papel deve iniciar o dono, nao assumir a rodada.
- **Cloud**: envio para fora exige autorizacao do projeto; nunca `.env`, chaves, dados pessoais,
  dumps ou codigo fora do escopo; toda chamada vai para `context/spend.md`; DeepSeek para em US$5.
- **Worktrees**: lanes paralelas em worktrees isolados; lane GLM e lane Claude nao compartilham
  arquivos nem transcrito; `claude-lane` edita no proprio worktree, `claude-juiz` so revisa.
- **Qualidade**: testes proporcionais ao risco sempre; teste vermelho = subtarefa incompleta;
  risco critico exige segunda revisao independente do autor.
- **Contexto**: CRG antes de tarefa nao trivial; pacote pequeno, nunca o repositorio inteiro.

Detalhes e tabelas de roteamento: `references/RULES_DIGEST.md` e, apos a copia, os documentos em
`agent-team/` (`HARD_RULES.md`, `ROUTING.md`, `FAILOVER.md`, `CAPACITY.md`).

## Limites

Nao gravar chaves no kit nem no repositorio: `ZAI_API_KEY` e `DEEPSEEK_API_KEY` ficam no ambiente.
Nao sobrescrever memoria existente (ledger, owner, spend, perfil). Nao iniciar lane antes de brief,
criterios de aceite e pacote CRG congelados.
