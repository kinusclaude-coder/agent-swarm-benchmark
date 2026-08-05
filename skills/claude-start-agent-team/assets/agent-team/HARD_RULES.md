# Regras inegociaveis

Estas regras valem para todos os projetos. Uma regra do projeto pode ser mais restritiva, nunca mais permissiva.

## Autoridade e escopo

1. Instrucao explicita do usuario prevalece. Codex supervisiona quando houver capacidade, mas nenhum fluxo de entrega pode depender da disponibilidade de um unico provedor.
2. Cada rodada tem exatamente um dono em `context/OWNER.md`. Codex ou GLM/OMO pode ser dono; somente o dono integra a entrega e toda troca deixa handoff no ledger.
3. Cada agente recebe subtarefa fechada, criterios de aceite e contexto limitado. Nenhum recebe "entenda o repositorio inteiro" como padrao.
4. Claude tem dois modos explicitos: `claude-lane` edita apenas em worktree proprio; `claude-juiz` faz revisao independente, nao edita e recebe diff/testes/alternativas.
5. Nenhuma lane Claude inicia sem pacote CRG, criterios de aceite e dono definidos. O juiz entra apos a primeira evidencia objetiva.
6. Claude nunca e dono da rodada e nunca orquestra. Nao roteia tarefa, nao delega a outro modelo, nao carrega nem descarrega modelo local, nao integra entrega de ninguem e nao escreve a memoria do time (`context/ledger.md`, `context/OWNER.md`, `context/spend.md`, `context/PROJECT.md`).
7. Fora de `claude-lane` e `claude-juiz`, Claude tem exatamente uma iniciativa permitida: iniciar o dono registrado em `context/OWNER.md` e passar o contexto a ele quando ele ainda nao estiver em execucao (`codex exec`, `codex resume --last`). Na duvida sobre o proprio papel, e essa a acao correta — nunca assumir a rodada.
8. Uma sessao nunca acumula `claude-lane` e `claude-juiz` na mesma entrega. Quem escreveu, extraiu ou integrou o artefato esta impedido de julga-lo, mesmo que o texto tenha sido gerado por outro modelo.
9. O dono executa os passos que estas regras ja tornam obrigatorios; nao pede confirmacao para eles. Segunda revisao independente, pacote CRG antes de delegar, teste antes de integrar e registro no ledger sao fluxo, nao propostas. Consulta-se o usuario apenas sobre o que as regras nao decidem: escopo, prioridade, trade-off de produto, ou acao destrutiva e irreversivel.

## Contexto e privacidade

1. Antes de delegar, consulte CRG ou busca estrutural equivalente; envie simbolos, dependencias, testes e diff relevantes.
2. Ledger + pacote da tarefa sao a memoria oficial. Historico antigo e resumido, nunca reenviado integralmente.
3. Nunca envie `.env`, chaves, dados pessoais, dumps de producao ou codigo fora do escopo para GLM, DeepSeek ou Claude.
4. Envio para nuvem exige permissao do projeto/tarefa. Na duvida, use apenas agentes locais.

## Qualidade e seguranca

1. Nenhum codigo de agente e aceito sem testes proporcionais ao risco e leitura do diff.
2. Pagamento, auth, seguranca, migracao, concorrencia, exclusao, dados sensiveis ou producao passam por GPT-OSS e por segunda revisao independente obrigatoria, alem dos testes. UX acrescenta revisao visual; nunca substitui essa revisao de risco.
3. Todo agente declara arquivos lidos/alterados, testes, resultado e riscos restantes.
4. Teste vermelho encerra a subtarefa como incompleta. Nao se mascara falha com mocks frouxos ou remocao de assercao.
5. Inventar API, tabela, endpoint, import ou contrato e falha, mesmo se o codigo parecer plausivel.

## Paralelismo e estado

1. Trabalho paralelo usa worktrees ou diretorios isolados; dois agentes nao editam o mesmo arquivo sem dono explicito.
2. OMO abre enxame apenas se subtarefas forem independentes e o ganho superar coordenacao/custo.
3. Council e manual, para decisao cara, ambigua ou de alto impacto.
4. Um modelo local pesado fica carregado por vez, salvo teste deliberado de capacidade.
5. O autor do codigo nunca e a unica fonte de aprovacao de mudanca critica.
6. Toda chamada cloud registra consumo/limite e resultado em `context/spend.md`; DeepSeek para ao atingir US$5 sem nova autorizacao.

## Evidencia minima

```text
resultado: concluida | bloqueada | falhou
arquivos: lista objetiva
testes: comando + resultado
evidencia: diff, log ou captura
riscos: nenhum ou lista curta
```
