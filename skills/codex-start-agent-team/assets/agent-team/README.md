# Sistema operacional do time de agentes

Esta pasta e portatil: copie-a para qualquer repositorio ou mantenha-a como referencia central. Ela define como o time escolhe contexto, delega, recupera falhas e mede qualidade/velocidade. Nao armazene chaves nela.

## Ordem do sistema

```text
Codex (supervisor e aprovacao final)
  -> code-review-graph (contexto estrutural minimo)
  -> oh-my-opencode-slim (delegacao apenas quando compensa)
  -> modelos locais e nuvem
  -> testes, diff e evidencia
  -> Codex decide o patch final
```

## Documentos operacionais

- [Regras inegociaveis](HARD_RULES.md)
- [Roteamento e papeis](ROUTING.md)
- [Substituicoes e recuperacao](FAILOVER.md)
- [Contexto e velocidade](CONTEXT_AND_SPEED.md)
- [Fluxo local e memoria](LOCAL_FLOW.md)
- [Harness para comparar times](HARNESS.md)
- [Politica de capacidade](CAPACITY.md)
- [Modelo para iniciar um projeto](templates/PROJECT.md)

## Papeis

| Papel | Agente | Quando usar |
| --- | --- | --- |
| Orquestracao, ferramentas e UX/UI | Codex | Sempre; escolhe contexto, executa e valida. |
| Lider tecnico local | GPT-OSS-120B | Pagamentos, seguranca, migracoes, concorrencia, revisao e debugging dificil. |
| Trabalhador rapido local | Qwen 35B | Triagem, logs, planos curtos e tarefas de baixo risco. |
| Executor economico | Qwen Coder 30B | Boilerplate, refactors mecanicos e fixtures; teste obrigatorio. |
| Reparo alternativo | Qwen Coder Next | Depois de falhas repetidas; carregar apenas nessa hora. |
| Escalada de contexto | GLM-5.2 | Monorepo, mudancas transversais e segunda implementacao. |
| Juiz de excecao | Claude Pro / Claude Code | Uso manual para segunda opiniao independente em mudancas criticas. |

Gemma esta deliberadamente fora do roteamento.

## Uso

```bash
cd agent-team
npm test
node scripts/team.mjs status
node scripts/team.mjs route "corrigir race condition no pagamento" --second-opinion
node scripts/team.mjs load gpt
node scripts/team.mjs chat gpt ../prompts/tarefa.md
node scripts/team.mjs unload gpt
```

`load` descarrega os outros modelos locais conhecidos antes de carregar o escolhido. Isso evita manter GPT-OSS, Qwen e Coder Next simultaneamente sem necessidade. O contexto pode ser definido de forma explicita:

```bash
node scripts/team.mjs load qwen --context 16384
```

## Contexto sem explodir RAM

Atualize `context/ledger.md` ao encerrar uma tarefa. Para criar um pacote pequeno para o agente, escolha apenas os arquivos relacionados:

```bash
node scripts/team.mjs packet ../prompts/tarefa.md ../index.html > /tmp/pacote.md
node scripts/team.mjs chat qwen /tmp/pacote.md
```

O roteiro e: ledger + tarefa + arquivos relevantes. Nao entregue o repositorio nem o historico inteiro.

## GLM e Claude

O GLM esta documentado no arquivo de configuracao como escalada em nuvem e espera `ZAI_API_KEY` quando um conector for adicionado. O kit nao faz essa chamada automaticamente para impedir envio acidental de codigo.

Claude Pro nao e usado como API pelo roteador. Quando a rota pedir segunda opiniao, abra o mesmo projeto no Claude Code, revise a proposta e traga a conclusao para o Codex executar e testar.

## Politica de qualidade

1. Todo codigo gerado por Qwen, Coder, GPT-OSS ou GLM passa por testes.
2. Falha em testes sobe para GPT-OSS; falhas repetidas podem acionar Coder Next.
3. Mudanca critica pode pedir Claude Pro como revisao independente.
4. Codex decide o patch final e verifica o resultado.

## Bootstrap no proximo repositorio real

No diretorio raiz do repositorio escolhido, execute:

```bash
/caminho/para/agent-team/scripts/bootstrap-crg.sh
```

O script recusa diretorios sem Git, configura CRG para Codex e OpenCode e constroi o primeiro grafo. OMO ja esta instalado no OpenCode com o preset global `glm-swarm`; para a rodada GLM, entre no worktree e rode o comando local configurado (atualmente `opencode --auto`).

O bootstrap tambem instala `.githooks/` e aponta `core.hooksPath` para la (so quando nao ha husky nem hook de terceiro). A partir dai cada commit atualiza o grafo e registra o resultado em `.git/crg-last-update`. Portao de frescor: `uvx code-review-graph status` deve mostrar `Built at commit` igual a `git rev-parse HEAD`; se divergir, o grafo esta velho e o contexto entregue aos agentes esta errado.

`.githooks/pre-commit` e um escudo intencional e inerte -- nao remova. Sem ele o instalador do CRG gravaria ali a versao quebrada, em diretorio versionado, e ela se propagaria para todo clone. O proprio arquivo explica o motivo.
