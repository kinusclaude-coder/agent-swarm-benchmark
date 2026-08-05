# Regras do time — digest operacional

Fonte completa depois da copia: `agent-team/HARD_RULES.md`, `ROUTING.md`, `FAILOVER.md`,
`CAPACITY.md`, `CONTEXT_AND_SPEED.md`, `LOCAL_FLOW.md`, `HARNESS.md`.
Uma regra do projeto pode ser mais restritiva, nunca mais permissiva.

## Posse da rodada

- Exatamente um dono por rodada em `context/OWNER.md`: `codex` | `glm-omo` | `gpt-oss-local` | `claude`.
  Modos: `qualidade` | `preservacao` | `contingencia`.
- Somente o dono integra a entrega. `claude-lane`, `claude-juiz`, GLM, DeepSeek e modelos
  locais executam subtarefas e nunca viram dono.
- Troca de dono: parar edicoes, registrar handoff no ledger, atualizar OWNER.md.
  `node scripts/team.mjs owner set <dono> --mode <modo> --worktree <caminho> --reason "<motivo>"`
  faz handoff e atualizacao juntos. `node scripts/team.mjs owner` valida e sai 1 se houver campo em aberto.
- O autor do codigo nunca e a unica aprovacao de mudanca critica.

## Cloud

- Envio para nuvem exige autorizacao do projeto/tarefa. Na duvida, apenas agentes locais.
- Nunca enviar `.env`, chaves, dados pessoais, dumps de producao ou codigo fora do escopo
  para GLM, DeepSeek ou Claude.
- Toda chamada cloud registra consumo/limite/resultado em `context/spend.md`.
  DeepSeek para em US$5 cumulativos sem nova autorizacao; `deepseek-v4-pro` so por escalada explicita.
- Capacidade Codex: verde >20% supervisiona; amarelo 10–20% sem novos subagentes;
  vermelho <=10% GLM/OMO assume. A entrega nunca depende de um unico provedor.

## Worktrees e paralelismo

- Trabalho paralelo usa worktrees ou diretorios isolados; dois agentes nao editam o mesmo
  arquivo sem dono explicito. Lane Claude e lane GLM nunca compartilham worktree nem transcrito.
- Enxame (OMO) so quando as subtarefas sao independentes e o ganho supera coordenacao/custo.
- Um modelo local pesado carregado por vez; descarregar o worker antes de carregar GPT-OSS.
- Council e manual, para decisao cara ou de alto impacto.

## Contexto

- Fluxo: `tarefa -> CRG (impacto/simbolos/testes) -> pacote pequeno -> agente -> diff/testes -> ledger`.
- Nenhum agente recebe "entenda o repositorio inteiro". Pacote = objetivo, aceite, resultado CRG,
  trechos necessarios, decisoes do ledger e comando de verificacao.
- Ledger + pacote sao a memoria oficial; historico antigo e resumido, nunca reenviado inteiro.

## Modos Claude

- `claude-lane`: implementa em worktree proprio, devolve diff/testes/resumo (<=800 tokens),
  para e reporta conflito se outra lane tocar o mesmo arquivo. Contrato: `templates/CLAUDE_LANE.md`.
- `claude-juiz`: revisao independente apos a primeira evidencia objetiva; nao edita, nao integra,
  nao revisa diff que a propria sessao produziu. Contrato: `templates/CLAUDE_JUDGE.md`.
  Saida: veredito, defeitos com arquivo/linha/cenario, testes ausentes, riscos (<=600 tokens).
- Os dois modos nunca coexistem na mesma sessao para a mesma entrega. Extrair a saida de outro
  modelo e grava-la no repo conta como lane: essa sessao perde o direito de julgar o resultado.
- Qualquer orquestrador registrado como dono — Codex, GLM/OMO ou Claude — roteia, delega, carrega
  modelo local, integra e escreve `ledger.md`, `OWNER.md`, `spend.md` e `PROJECT.md`.
- A independencia vem da regra 8, nao da identidade do orquestrador: quem escreveu ou integrou nao
  julga, seja qual for o modelo.
- Na duvida sobre o proprio papel, leia `OWNER.md`. Se o dono e outro e nao esta em execucao,
  inicie-o e passe o contexto (`codex exec`, `codex resume --last`). So assuma a rodada com handoff
  registrado no ledger.

## Qualidade e evidencia

- Todo codigo de agente passa por testes proporcionais ao risco e leitura do diff.
- Pagamento, auth, seguranca, migracao, concorrencia, exclusao, dados sensiveis ou producao:
  GPT-OSS + segunda revisao independente obrigatoria.
- Teste vermelho encerra a subtarefa como incompleta; nao mascarar com mock frouxo ou assercao removida.
- Inventar API, tabela, endpoint, import ou contrato e falha.

```text
resultado: concluida | bloqueada | falhou
arquivos: lista objetiva
testes: comando + resultado
evidencia: diff, log ou captura
riscos: nenhum ou lista curta
```

## Roteamento resumido

| Sinal | Primeiro destino | Escalada |
| --- | --- | --- |
| Logs, leitura de modulo, plano curto | Qwen 35B | GPT-OSS |
| Mapeamento paralelo, testes afetados | DeepSeek V4 Flash | GLM/Claude se editar fluxo critico |
| Renomear, fixtures, refactor mecanico | Qwen Coder 30B | GPT-OSS se falhar contrato/teste |
| Duas falhas similares de teste | Qwen Coder Next | GPT-OSS na terceira |
| Pagamento, auth, migracao, seguranca | GPT-OSS | Claude manual; GLM se autorizado |
| Monorepo, mudanca transversal | GLM + Claude em lanes separadas | GPT-OSS revisa risco |
| UX/UI, acessibilidade | Codex | Claude para critica independente |

Gemma esta fora do roteamento. `--risk` e obrigatorio em `route`: nao existe risco padrao.
