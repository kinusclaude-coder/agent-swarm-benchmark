// agent-team:crg-plugin-corrigido
// ^ marcador. O bootstrap troca o plugin quando NAO encontra esta linha.
// Nao detectamos pelo defeito (`app.on(`) porque este proprio arquivo cita
// `app.on(` no comentario abaixo -- o bootstrap se acharia quebrado e trocaria
// o arquivo por ele mesmo a cada execucao.
import type { Plugin } from "@opencode-ai/plugin"

/**
 * code-review-graph para OpenCode -- versao corrigida pelo kit agent-team.
 *
 * A versao que `code-review-graph install --platform opencode` escreve NAO
 * funciona. Ela usa `app.on("file.edited", ...)`, e o opencode:
 *
 *   1. nao expoe `app.on` -- um plugin devolve um objeto de hooks;
 *   2. nao tem os eventos `file.edited` nem `session.created`.
 *
 * O plugin quebra no carregamento ("app.on is not a function") e nenhuma linha
 * dele jamais roda. Somado ao hook de git que chamava o binario fora do PATH,
 * o grafo ficava sem nenhum caminho automatico de atualizacao -- envelhecendo
 * em silencio enquanto o AGENTS.md afirmava "the graph auto-updates via hooks".
 *
 * Hooks reais do opencode: chat.*, tool.execute.*, permission.ask,
 * command.execute.before, shell.env, tool.definition, experimental.*.
 *
 * Sempre via `uvx`: o binario code-review-graph nao fica no PATH.
 */

const FERRAMENTAS_QUE_ESCREVEM = new Set(["write", "edit", "patch", "multiedit"])

export default (async ({ $ }) => {
  let atualizando = false

  return {
    "tool.execute.after": async (input: { tool: string }) => {
      if (!FERRAMENTAS_QUE_ESCREVEM.has(input.tool?.toLowerCase?.())) return
      // Edicoes em rajada disparariam varios updates concorrentes sobre o mesmo
      // banco; um de cada vez basta, o proximo pega o estado acumulado.
      if (atualizando) return
      atualizando = true
      try {
        await $`uvx code-review-graph update --skip-flows`.quiet()
      } catch {
        // Nunca interrompe o trabalho por causa do grafo.
      } finally {
        atualizando = false
      }
    },
  }
}) satisfies Plugin
