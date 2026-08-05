# Dono operacional da rodada

Preencha antes de qualquer agente editar. Existe exatamente um dono por rodada e somente ele integra a entrega. Troca de dono exige handoff registrado em `ledger.md`.

- owner: codex
- mode: qualidade
- worktree: nao definido
- timestamp: nao definido
- reason: nao definido

Valores aceitos: owner `codex` | `glm-omo` | `gpt-oss-local` | `claude`; mode `qualidade` | `preservacao` | `contingencia`.

`claude-lane`, `claude-juiz`, GLM, DeepSeek e os modelos locais executam subtarefas; nenhum deles vira dono da rodada nem integra a entrega.

## Troca de dono

1. Pare novas edicoes na worktree anterior.
2. Registre objetivo, aceite, estado dos testes, diff e decisoes pendentes no ledger.
3. Atualize os campos acima antes de iniciar a nova lane.

`node scripts/team.mjs owner set <dono> --mode <modo> --worktree <caminho> --reason "<motivo>"` faz os passos 2 e 3 juntos.

`node scripts/team.mjs owner` valida este arquivo e sai com codigo 1 se houver mais de um dono ou campo em aberto.
