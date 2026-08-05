---
name: start-agent-team
description: |
  Inicia o time de agentes (Codex + modelos locais + lanes cloud GLM/Claude/DeepSeek) em um projeto. Valida Git, copia o kit agent-team sem sobrescrever, cria o perfil do projeto, define o dono unico da rodada, roda os testes do kit e configura o code-review-graph. Use ao comecar um repositorio novo, ao retomar um repo sem agent-team, ou quando pedirem para iniciar/preparar o time de agentes.
triggers:
  - "iniciar o time de agentes"
  - "start agent team"
  - "preparar agent-team"
  - "bootstrap do time"
---

# Iniciar o time de agentes

Coloca o sistema operacional do time em um repositorio e deixa a primeira rodada pronta:
contexto por CRG, dono unico, ledger e criterios de aceite. Nesta skill, Claude opera como
**lane** ou **juiz** — nunca como dono da rodada.

## Comando

```bash
~/.claude/skills/start-agent-team/scripts/start_agent_team.sh <caminho-do-repo>
```

Opcoes: `--owner codex|glm-omo|gpt-oss-local|claude`, `--mode qualidade|preservacao|contingencia`,
`--kit <caminho>` (ou `AGENT_TEAM_KIT_SRC`), `--install-missing`, `--no-crg`, `--no-tests`, `--dry-run`.

O script e idempotente: recusa diretorio sem Git, copia o kit apenas onde o arquivo nao existe,
preserva `ledger.md`, `OWNER.md`, `spend.md` e `PROJECT.md` ja preenchidos, define o dono somente
se `OWNER.md` estiver em aberto e registra o handoff no ledger. Use `--dry-run` primeiro quando o
repo ja tiver `agent-team/`. Sem `uvx`, o CRG e pulado com aviso; sem `node`, testes e dono
ficam manuais.

Se o repositorio nao for Git, ofereca `git init` ao usuario antes de rodar — nao rode por conta propria.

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

Instalar dependencia e mudanca no ambiente do usuario: rode o script sem a flag primeiro, mostre a
lista do que falta e so use `--install-missing` com aprovacao explicita.

## Depois de rodar

1. Preencher `agent-team/context/PROJECT.md`: objetivo, criterios de aceite verificaveis, risco
   (`baixo|medio|alto|critico`), arquivos proibidos, politica de cloud. O script inicializa
   cloud como **local somente**; liberar nuvem e decisao explicita do usuario.
2. `cd agent-team && node scripts/team.mjs doctor`.
3. `node scripts/team.mjs route "<tarefa>" --risk <nivel>` — `--risk` e obrigatorio.
4. `node scripts/team.mjs packet <tarefa.md> <arquivos...>` antes de delegar a qualquer agente.
5. Fechar com entrada no `ledger.md`: arquivos, testes executados, resultado, riscos.

## Regras que a skill preserva

- **Posse**: um unico dono por rodada em `context/OWNER.md` (`codex` | `glm-omo` | `gpt-oss-local` | `claude`);
  so o dono integra a entrega; troca exige handoff no ledger via
  `node scripts/team.mjs owner set <dono> --mode <modo> --worktree <caminho> --reason "<motivo>"`.
  Claude, GLM, DeepSeek e modelos locais executam subtarefas e nunca viram donos.
- **Cloud**: envio para fora exige autorizacao do projeto; nunca `.env`, chaves, dados pessoais,
  dumps de producao ou codigo fora do escopo; toda chamada registra consumo/limite/resultado em
  `context/spend.md`; DeepSeek para em US$5 cumulativos sem nova autorizacao.
- **Worktrees**: lanes paralelas em worktrees isolados; a lane Claude nao toca arquivos da lane GLM
  nem recebe o transcrito dela; se as duas mudarem o mesmo arquivo, parar e devolver o conflito.
- **Modos Claude**: `claude-lane` implementa no proprio worktree e devolve diff, testes e resumo de
  ate 800 tokens; `claude-juiz` entra apos a primeira evidencia objetiva, nao edita, nao integra,
  nao revisa diff que a propria sessao produziu, e responde com veredito, defeitos
  (arquivo/linha/cenario), testes ausentes e riscos em ate 600 tokens. Nenhuma lane comeca sem
  pacote CRG, criterios de aceite e dono definidos. Os dois modos nunca coexistem na mesma sessao
  para a mesma entrega: extrair a saida de outro modelo e grava-la no repo ja conta como lane.
- **Quem orquestra e quem esta em `OWNER.md`**, seja Codex, GLM/OMO ou Claude: roteia tarefa,
  delega, carrega modelo local, integra entrega e escreve `ledger.md`, `OWNER.md`, `spend.md` e
  `PROJECT.md`. Rodar o `start_agent_team.sh` e preparar o repositorio, nao virar dono. A
  independencia vem da regra 8 — quem escreveu ou integrou nao julga —, nao da identidade do
  orquestrador. Na duvida sobre o proprio papel, leia `OWNER.md`: se o dono e outro e nao esta em
  execucao, inicie-o e passe o contexto (`codex exec`, `codex resume --last`); so assuma a rodada
  com handoff registrado no ledger.
- **Qualidade**: testes proporcionais ao risco sempre; teste vermelho encerra a subtarefa como
  incompleta; pagamento, auth, seguranca, migracao, concorrencia e producao exigem segunda revisao
  independente do autor. Inventar API, tabela, endpoint ou contrato e falha.
- **Contexto**: CRG antes de tarefa nao trivial; pacote pequeno (objetivo, aceite, simbolos, testes,
  ledger), nunca o repositorio ou o historico inteiro.

Detalhes e tabelas de roteamento: `references/RULES_DIGEST.md` e, apos a copia, os documentos em
`agent-team/` (`HARD_RULES.md`, `ROUTING.md`, `FAILOVER.md`, `CAPACITY.md`, `LOCAL_FLOW.md`).

## Limites

Nao gravar chaves no kit nem no repositorio (`ZAI_API_KEY`, `DEEPSEEK_API_KEY` ficam no ambiente).
Nao sobrescrever memoria existente (ledger, owner, spend, perfil). Nao virar orquestrador
permanente: quem integra e o dono registrado em `OWNER.md`.
