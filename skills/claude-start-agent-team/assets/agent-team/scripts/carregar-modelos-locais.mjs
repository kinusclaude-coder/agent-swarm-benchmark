#!/usr/bin/env node
// Carrega os modelos locais com o contexto e o paralelismo declarados em
// config/agents.json.
//
// Por que existe: a configuracao de carga do LM Studio NAO sobrevive a um
// restart. Depois de reiniciar, todo modelo volta ao padrao (8192 de contexto,
// parallel 4), e a queda e invisivel -- as lanes continuam respondendo, so que
// truncando o pacote CRG. Foi assim que o `gpt` passou a rodar com 8192
// enquanto o agents.json declarava 131072.
//
// Uso:  node agent-team/scripts/carregar-modelos-locais.mjs [--dry-run]
//
// Depois rode `node agent-team/scripts/check-lanes.mjs` para confirmar.

import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const LMS = join(homedir(), '.lmstudio/bin/lms')
const DRY = process.argv.includes('--dry-run')

const cfg = JSON.parse(readFileSync(join(AQUI, '..', 'config', 'agents.json'), 'utf8'))
const locais = Object.entries(cfg.localAgents ?? {})

// Quais modelos ja estao carregados, e com qual contexto.
async function jaCarregados() {
  try {
    const r = await fetch('http://127.0.0.1:1234/api/v0/models', { signal: AbortSignal.timeout(8000) })
    const j = await r.json()
    return new Map(j.data.filter((m) => m.state === 'loaded').map((m) => [m.id, m.loaded_context_length]))
  } catch {
    console.error('LM Studio nao respondeu em 127.0.0.1:1234. Ele esta rodando?')
    process.exit(1)
  }
}

// Modelos que o preset ativo realmente usa. Carregar todo local declarado
// encheria a RAM a toa: o `next` sozinho ocupa GBs e so entra em cena depois de
// falhas repetidas de teste, sob demanda.
function modelosDoPreset() {
  const cfg = JSON.parse(readFileSync(join(homedir(), '.config/opencode/oh-my-opencode-slim.json'), 'utf8'))
  const preset = cfg.presets?.[cfg.preset] ?? {}
  const usados = new Set()
  for (const conf of Object.values(preset)) {
    const ref = conf?.model
    if (typeof ref === 'string' && ref.startsWith('lmstudio/')) usados.add(ref.slice('lmstudio/'.length))
  }
  return usados
}

let emUso
try {
  emUso = modelosDoPreset()
} catch {
  console.error('Nao consegui ler o preset do oh-my-opencode-slim; abortando para nao encher a RAM.')
  process.exit(1)
}

const carregado = await jaCarregados()
let mudou = 0

for (const [apelido, a] of locais) {
  const { model, contextLength, parallel = 2 } = a
  if (!model || !Number.isFinite(contextLength)) continue

  if (!emUso.has(model)) {
    console.log(`  fora do preset  ${apelido.padEnd(7)} ${model}  -- nao carregado`)
    continue
  }

  const atual = carregado.get(model)
  if (atual === contextLength) {
    console.log(`  ja ok      ${apelido.padEnd(7)} ${model}  (${atual})`)
    continue
  }
  if (atual === undefined) {
    console.log(`  ausente    ${apelido.padEnd(7)} ${model}  -- carregando`)
  } else {
    console.log(`  ajustando  ${apelido.padEnd(7)} ${model}  ${atual} -> ${contextLength}`)
  }

  const args = ['load', model, '-c', String(contextLength), '--parallel', String(parallel), '--ttl', '3600', '--yes']
  if (DRY) {
    console.log(`             [dry-run] ${LMS} ${args.join(' ')}`)
    continue
  }
  try {
    if (atual !== undefined) execFileSync(LMS, ['unload', model], { stdio: 'ignore' })
    execFileSync(LMS, args, { stdio: 'ignore' })
    mudou++
  } catch (e) {
    console.error(`             FALHOU: ${e.message.split('\n')[0]}`)
    console.error('             Se faltar RAM, reduza contextLength em config/agents.json.')
    process.exit(1)
  }
}

console.log(DRY ? '\n[dry-run] nada foi alterado.' : `\n${mudou} modelo(s) recarregado(s).`)
