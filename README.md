# Agent Swarm Benchmark

Skills reutilizaveis para iniciar o time de agentes em qualquer repositorio Git.

## Inicio rapido

1. Abra o repositorio do projeto no Codex ou no Claude Code.
2. Peça: `inicie o time de agentes neste projeto`.
3. Na primeira maquina, permita a instalacao das dependencias:

```bash
~/.codex/skills/start-agent-team/scripts/start_agent_team.sh /caminho/do-projeto --install-missing
```

No Claude Code, troque `~/.codex` por `~/.claude`.

4. Preencha `agent-team/context/PROJECT.md` com objetivo, criterios de aceite, risco e politica de cloud.
5. Passe a primeira tarefa em linguagem normal. O roteador escolhe a lane, carrega/descarrega o modelo local necessario e exige testes.

## Status durante o trabalho

Cada lane publica atualizacoes curtas nesta forma:

```text
TIME: <lane> | MODELO: <nome> | TAREFA: <resumo> | ETA: <estimativa> | ESTADO: <em andamento|teste|bloqueado|concluido>
```

O ultimo estado fica em `agent-team/context/STATUS.md`. A skill nao consegue alterar o rodape nativo da interface do Codex ou Claude; esta linha nas mensagens e o arquivo sao o canal oficial.

## Segredos

Nunca coloque chaves no repositorio. Configure `DEEPSEEK_API_KEY` e `ZAI_API_KEY` apenas no ambiente quando for usar essas lanes.
