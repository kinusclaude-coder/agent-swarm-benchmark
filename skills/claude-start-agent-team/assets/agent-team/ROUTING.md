# Roteamento e papeis

Codex classifica a tarefa antes de escolher modelo. O objetivo e minimizar tempo ate testes verdes, nao maximizar quantidade de agentes ou tokens.

| Papel | Principal | Uso | Limite |
| --- | --- | --- | --- |
| Supervisor preferencial | Codex | planejamento, UX/UI, ferramentas, aceitacao e verificacao | usar quando houver capacidade; nunca ser ponto unico de falha |
| Supervisor de continuidade | GLM-5.2 / OMO | coordenacao operacional quando Codex estiver indisponivel ou preservado | sempre produz evidencia suficiente para entrega sem Codex |
| Contexto | code-review-graph | AST, impacto, testes e fatias relevantes | sempre antes de tarefa nao trivial |
| Delegacao | oh-my-opencode-slim | Explorer, Fixer e Council em paralelo | so quando compensa |
| Lider local | GPT-OSS-120B | arquitetura, codigo critico, depuracao e revisao | caro em RAM |
| Explorador rapido | Qwen 35B | triagem, logs, reconhecimento e plano curto | nao aprova risco alto sozinho |
| Executor economico | Qwen Coder 30B | boilerplate, fixtures, refactor mecanico e testes | testes obrigatorios |
| Reparo alternativo | Qwen Coder Next | falhas repetidas de teste | descarregado fora desse caso |
| Enxame cloud principal | GLM-5.2 | mudanca ampla, contexto grande e subtarefas paralelas | cloud autorizado somente |
| Enxame economico | DeepSeek V4 Flash API (`deepseek-v4-flash` / Flash-0731) | Explorer, testes, investigacao e Fixer isolado | teto inicial de US$5; precisa vencer harness para subir de risco |
| Enxame cloud pareado | Claude Max / Claude Code | Explorer, Fixer, implementacao e revisao em paralelo ao GLM | usar o comando configurado e worktrees isolados |

Gemma esta fora do roteamento atual.

## Matriz de decisao

| Sinal | Primeiro destino | Escalada |
| --- | --- | --- |
| Logs, leitura de modulo, plano curto | Qwen 35B | GPT-OSS se testes divergirem |
| Mapeamento paralelo, testes afetados ou segunda investigacao cloud | DeepSeek V4 Flash API | GLM/Claude se precisar editar fluxo critico |
| Renomear, fixtures, unit test, refactor mecanico | Qwen Coder 30B | GPT-OSS se falhar contrato/teste |
| Duas falhas similares de teste | Qwen Coder Next | GPT-OSS em terceira falha ou risco alto |
| Pagamento, auth, migracao, seguranca, concorrencia | GPT-OSS | Claude manual; GLM para paralelismo autorizado |
| Monorepo ou varios servicos | GLM-5.2 e Claude Max em lanes separadas | GPT-OSS revisa o risco; DeepSeek entra apos avaliacao |
| UX/UI, acessibilidade, screenshot | Codex | Claude para critica independente se necessario |

## Mapeamento OMO

Codex entrega pacote CRG e criterios de aceite. OMO e usado somente dentro da tarefa complexa:

| Agente OMO | Modelo | Saida |
| --- | --- | --- |
| Explorer | Qwen 35B ou DeepSeek API | impacto, arquivos e testes afetados |
| Fixer | GLM-5.2 ou Coder 30B | patch pequeno + testes |
| Oracle | GPT-OSS-120B | risco e correcao dificil |
| Council | GLM + GPT-OSS + Claude manual | insumos para decisao do Codex |

DeepSeek entra como Explorer/Tester do Council enquanto o credito inicial estiver em validacao. Nao recebe sozinho tarefas de pagamento, auth, migracao ou producao.

`deepseek-v4-pro` e reserva de escalada: nao entra no roteamento normal nem consome o teto de Flash sem autorizacao explicita. A base OpenAI e `https://api.deepseek.com`; a base Anthropic, se um cliente exigir esse formato, e `https://api.deepseek.com/anthropic`.

Nao crie um segundo orquestrador permanente: OMO coordena o enxame; Codex continua dono do fluxo.

## Escada de revisao local

Revisao critica sobe por niveis. O gatilho para subir NAO e "o revisor falhou"
-- revisao que falha e invisivel: um revisor que nao achou nada e um revisor que
achou nada produzem a mesma saida. O gatilho e **"nao achou nada"**, que e
justamente a resposta menos confiavel de um revisor.

| Nivel | Modelo | Sobe quando |
| --- | --- | --- |
| 1 | GPT-OSS-20B (local, 12GB, sempre carregado) | sempre comeca aqui |
| 2 | GPT-OSS-120B (local, 63GB, sob demanda) | o nivel 1 nao achou nada, OU a mudanca e de classe critica |
| 3 | DeepSeek V4 Flash ou claude-juiz | o nivel 2 tambem nao achou nada em mudanca critica |

Classe critica (do HARD_RULES): pagamento, auth, seguranca, migracao,
concorrencia, exclusao, dados sensiveis, producao. Nessas, o nivel 2 e
obrigatorio desde o inicio -- nao se espera o nivel 1 falhar.

### Por que a escada, e nao um revisor so

Taxa de deteccao medida em 2026-08-05, defeito plantado conhecido, 10 amostras:

| Modelo | Achou |
| --- | --- |
| GPT-OSS-120B | 7/10 |
| GPT-OSS-20B | 3/10 |
| Qwen3-Coder-Next 80B | 0/3 |
| Qwen 35B | 0/1 |

Nenhum revisa de forma confiavel sozinho: ate o melhor deixa passar 3 de cada
10. Dois revisores independentes a 70% deixam escapar ~9%, contra 30% de um so.
E a base numerica da regra de segunda revisao obrigatoria do HARD_RULES.

### Coreografia de memoria

Os niveis 1 e 2 nao cabem carregados ao mesmo tempo com os demais locais (12 +
63 + 37 passa dos 128GB). Subir de nivel exige descarregar o nivel 1; sao ~13s.
Em compensacao, o dia a dia roda com 60% de RAM livre em vez de 18%.

Reaplique a configuracao com:
    node agent-team/scripts/carregar-modelos-locais.mjs


## Modos de capacidade

| Modo | Orquestrador operacional | Revisor final | Quando usar |
| --- | --- | --- | --- |
| Qualidade | Codex | Codex + testes | ha capacidade Codex e a tarefa pede UX, julgamento ou sintese forte |
| Preservacao | GLM / OMO | GPT-OSS + testes | preservar Codex para um marco ou ele esta perto do limite |
| Contingencia cloud | GPT-OSS local | GLM ou Claude, se disponivel | GLM/Claude atingiram limite ou cloud esta proibida |

Em todos os modos, a entrega fecha com testes e diff revisado; a presenca de Codex melhora a confianca, mas nao e requisito para concluir.

## Inicio operacional

Para iniciar a lane GLM via OpenCode, use o comando configurado no ambiente a partir do worktree daquela rodada. O padrao e `opencode --auto`; `AGENT_TEAM_GLM_SWARM_COMMAND` pode substitui-lo. Nao inicie a sessao antes de congelar brief, criterios de aceite e pacote CRG.

O comando Claude configurado (padrao `claudenow`) e uma lane ativa: use seus subagentes/background para Explorer, Fixer ou revisao, sempre em worktree separado do GLM. `AGENT_TEAM_CLAUDE_REVIEW_COMMAND` pode substitui-lo. Claude recebe pacote CRG e criterios de aceite, devolve diff/testes/resumo e nao mistura estados com a rodada GLM.
