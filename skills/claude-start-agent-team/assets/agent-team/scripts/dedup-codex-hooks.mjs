#!/usr/bin/env node
// Remove hooks repetidos de ~/.codex/hooks.json.
//
// Por que isto existe: o instalador do code-review-graph so reconhece a propria
// entrada literal. Depois que o bootstrap a corrige para `uvx`, ele deixa de
// reconhece-la e ACRESCENTA outra copia -- entao o update do grafo passa a rodar
// duas vezes por tool use, e piora a cada bootstrap.
//
// Mora em arquivo proprio, e nao embutido no bootstrap-crg.sh, para que
// test/bootstrap-crg.test.mjs possa exercitar a logica sem instalar nada.

import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';

/**
 * Chave de identidade de um hook.
 *
 * O matcher ENTRA na chave de proposito. Sem ele, dois gatilhos diferentes que
 * disparam o mesmo comando (por exemplo `Write|Edit|Bash` e `NotebookEdit`)
 * seriam tratados como duplicata, e o segundo gatilho sumiria do arquivo de
 * configuracao do usuario em silencio -- perdendo cobertura que ele escolheu ter.
 */
function hookKey(matcher, hook) {
  return JSON.stringify([matcher ?? null, hook]);
}

/**
 * Remove hooks repetidos, preservando a primeira ocorrencia de cada um.
 * Nao muta a entrada.
 *
 * @param {unknown} config conteudo ja parseado de hooks.json
 * @returns {{config: unknown, removed: number}}
 */
export function dedupHooks(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { config, removed: 0 };
  }
  const hooks = config.hooks;
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) {
    return { config, removed: 0 };
  }

  const out = structuredClone(config);
  let removed = 0;

  for (const [trigger, entries] of Object.entries(out.hooks)) {
    if (!Array.isArray(entries)) continue;
    const seen = new Set();

    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || !Array.isArray(entry.hooks)) continue;
      entry.hooks = entry.hooks.filter((hook) => {
        const key = hookKey(entry.matcher, hook);
        if (seen.has(key)) {
          removed++;
          return false;
        }
        seen.add(key);
        return true;
      });
    }

    // Entrada que ficou sem nenhum hook nao serve para nada. Entradas que nunca
    // tiveram `hooks` nao sao nossas -- preservamos como estao.
    out.hooks[trigger] = entries.filter(
      (entry) => !entry || !Array.isArray(entry.hooks) || entry.hooks.length > 0,
    );
  }

  return { config: out, removed };
}

/**
 * Aplica o dedup no arquivo. Grava apenas se algo mudou, com backup.
 * JSON invalido nao e um erro nosso: nao mexemos e seguimos.
 *
 * @returns {{removed: number, skipped?: string}}
 */
export function dedupFile(path) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { removed: 0, skipped: 'json invalido' };
  }

  const { config, removed } = dedupHooks(parsed);
  if (removed > 0) {
    copyFileSync(path, `${path}.pre-dedup`);
    writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  }
  return { removed };
}

// CLI: `node dedup-codex-hooks.mjs <caminho>`
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2];
  if (!path) {
    console.error('uso: dedup-codex-hooks.mjs <caminho-do-hooks.json>');
    process.exit(2);
  }
  const { removed, skipped } = dedupFile(path);
  if (skipped) {
    console.log(`  ignorado: ~/.codex/hooks.json (${skipped})`);
  } else if (removed > 0) {
    console.log(`  deduplicado: ~/.codex/hooks.json (${removed} hook(s) repetido(s) removido(s))`);
  } else {
    console.log('  sem duplicatas: ~/.codex/hooks.json');
  }
}
