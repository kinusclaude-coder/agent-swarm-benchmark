# Plano: integridade de infraestrutura, checador do projeto e handoff (CRG + agent-team)

> Estado: **rascunho para revisão independente (claude-juiz)**. Não implementar antes do veredito.
> Dono: glm-omo | Data: 2026-08-05

## 1. Contexto e causa raiz

Durante a Fase 2, o grafo do code-review-graph (CRG) ficou **stale** do bootstrap até o fim (4 arquivos/64 nós, só o kit agent-team; o app TS nunca entrou). Consequência: CRG inútil para revisão/impacto; queda para leitura direta de arquivos (mais tokens).

Causa raiz confirmada — `.git/hooks/pre-commit` (instalado pelo CRG):
```sh
if command -v code-review-graph >/dev/null 2>&1; then
    code-review-graph update || true
    code-review-graph detect-changes --brief || true
fi
```
- `command -v code-review-graph` é **sempre falso**: o binário não está no PATH (só existe via `uvx code-review-graph`). Bloco inteiro pulado a cada commit.
- `|| true` mascararia a falha mesmo se rodasse.
- É `pre-commit` (dispara só em `git commit`), então **não cobre edições em sessão** pelas ferramentas do opencode.

Lesson: confiabilidade unicamente em hook git + binário no PATH é frágil. Frescor do grafo deve ter um caminho determinístico independente de hook/PATH.

## 2. Princípio de projeto

**Primário = portão de pré-voo via MCP** (`build_or_update_graph_tool`, independente de PATH). **Secundário = hook versionado via uvx** (bônus, atualiza no commit). Um **checador** roda em início de sessão/rodada/handoff para verificar tudo que é crítico. **Sem agente vigia dedicado** (overkill; `HARD_RULES.md` proíbe segundo orquestrador permanente; o checador é um script, não um agente).

## 3. Entregáveis (a criar APÓS revisão)

### 3.1 Hook versionado (sobe pro repo)
- Criar **`.githooks/post-commit`** (versionado) usando `uvx`:
  ```sh
  #!/bin/sh
  uvx code-review-graph update >/dev/null 2>&1 || true
  ```
  (post-commit, não pre-commit: o grafo deve refletir o estado pós-commit; e evita atrasar/quebrar o commit.)
- **Bootstrap** (`agent-team/scripts/bootstrap-crg.sh`) executa `git config core.hooksPath .githooks` (torna o hook versionado ativo). Remover/substituir o hook local antigo em `.git/hooks/pre-commit`.
- Documentar no `agent-team/README.md`: rodar o bootstrap ao clonar.

### 3.2 Portão de pré-voo no AGENTS.md (versionado)
Adicionar seção curta ao `AGENTS.md`:
> Antes de qualquer revisão/delegação/rodada: comparar `graph.built_at_sha` (de `list_graph_stats`) com `git rev-parse HEAD`. Se divergentes → `build_or_update_graph` incremental (full só se corrupto/linguagem nova). Depois usar `get_minimal_context` + `detect_changes`/`get_review_context`/`query_graph` em vez de ler arquivos inteiros.

### 3.3 Checador do projeto: `agent-team/scripts/check.mjs`
Script reutilizável, saída verde/amarelo/vermelho por item. Verifica:
1. **CRG MCP** atende (chama tool leve `list_graph_stats`); grafo `head_sha == git HEAD`; node count > 0 e linguagens esperadas presentes (TS).
2. **Hook**: `git config core.hooksPath` aponta para `.githooks`; arquivo existe e contém `uvx`; `command -v uvx` ok.
3. **Lanes locais**: LM Studio responde em `127.0.0.1:1234/v1/models` (HEAD/200); `team.mjs status` roda.
4. **Lanes cloud/comando**: `claudenow` no PATH; presença de `ZAI_API_KEY`/`DEEPSEEK_API_KEY` (informa ausência como amarelo, não bloqueia).
5. **Dono/estado**: `OWNER.md` tem dono único válido; `STATUS.md` e `ledger.md` existem e não estão vazios; `spend.md` sem linha de teto estourado (DeepSeek > US$5).
6. **Git**: `git status --short` (avisa working tree suja, não bloqueia); branch atual.
- Modo `--strict`: amarelo vira bloqueio (para handoff). Modo default: só reporta.
- Chamado em: início de sessão, antes de rodada, e no handoff.

### 3.4 Checklist de handoff/resume (Codex↔GLM) — novo `agent-team/HANDOFF.md`
Sequência obrigatória ao trocar dono ou retomar:
1. Rodar `check.mjs --strict` → tudo verde.
2. CRG: confirmar `built_at_sha == HEAD`; se não, `build_or_update`.
3. `team.mjs owner set <novo-dono> --mode <modo> --worktree <caminho> --reason "<motivo>"` (atualiza OWNER + ledger).
4. Preencher no ledger: objetivo, aceite, estado dos testes, diff pendente, decisões pendentes.
5. Confirmar que o orquestrador **destinatário** tem os acessos: GLM/OMO → MCP CRG no `opencode.jsonc` (presente); Codex → CRG no config próprio; `claudenow` disponível se houver revisão.
6. Confirmar `STATUS.md` e `spend.md` coerentes com o novo dono.
7. Git: working tree conhecida (commitar pendências ou registrar no ledger como pendência).
Referência cruzada: `FAILOVER.md` (troca de modelo) permanece; este cobre **troca de orquestrador/dono**.

## 4. Quando cada coisa roda

| Gatilho | Ação |
| --- | --- |
| Início de sessão/rodada | `check.mjs` |
| Antes de revisar/delegar | sha-gate (AGENTS.md) + `get_minimal_context` |
| A cada commit | `.githooks/post-commit` (uvx update) |
| Troca/resume de dono | `check.mjs --strict` + `owner set` + handoff no ledger |

## 5. Escopo e não-escopo
- **Dentro:** hook versionado, sha-gate, check.mjs, HANDOFF.md, docs.
- **Fora:** mudar `lib/http.ts erro()`, alterar semântica de rotas, criar agente vigia, rebuild full como rotina.

## 6. Riscos e trade-offs
- `core.hooksPath` exige execução do bootstrap em cada clone (documentar; o checker avisa se não estiver configurado).
- `uvx` tem cold-start de alguns segundos no primeiro uso (aceitável em commit).
- O sha-gate depende do orquestrador seguir o AGENTS.md (disciplina, não garantia técnica) — daí o `check.mjs` como rede de segurança.
- Checker consulta LM Studio via rede local (já confirmado respondendo 200); falha de rede vira amarelo, não bloqueia trabalho cloud/local não-LM.

## 7. Aceite (verificável após implementação)
- Após `git commit`, `list_graph_stats` mostra `head_sha == HEAD` e cobre o arquivo commitado.
- Editar um arquivo em sessão e disparar o sha-gate dispara rebuild incremental.
- `check.mjs` reporta o hook quebrado hoje (antes do fix) como vermelho; verde após o fix.
- HANDOFF.md cobre os 7 passos; `owner set` já existe no kit.
