#!/usr/bin/env node
// Mede onde o trabalho da rodada esta caindo: local (gratuito) ou nuvem (com cota).
//
// POR QUE EXISTE: o HARD_RULES diz que "nenhum fluxo de entrega pode depender da
// disponibilidade de um unico provedor". Num dia de trabalho real isso foi violado sem
// ninguem notar -- o orquestrador cloud chegou a 79% da cota fazendo trabalho que os
// modelos locais fariam de graca, enquanto o DeepSeek ficava com US$5 intactos e o
// Qwen 35B nao era chamado uma vez. Nada media, entao ninguem viu.
//
// O QUE ELE NAO MEDE, e e importante saber:
//  - A cota do plano de assinatura (Z.AI e afins). Ela nao aparece em token nem em
//    dolar; so na interface do provedor. Este script mede custo e distribuicao, nao cota.
//  - Comparacao com "uso solo". Nenhum projeto roda duas vezes, uma solo e outra em
//    time. O percentual abaixo e a fatia do trabalho que foi para local -- num uso solo
//    ela seria 0% por definicao, o que e tautologia, nao medicao.
//  - A contagem por mencao no ledger e aproximacao. Um modelo citado tres vezes numa
//    entrada conta tres. Serve para tendencia, nao para precisao.
//
// Uso:  node agent-team/scripts/medir-carga.mjs

import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = join(AQUI, '..', '..')
const sh = (c) => { try { return execSync(c, { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }
const ler = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')

const stats = sh('opencode stats 2>/dev/null')
const campo = (re, pad = '?') => (stats.match(re) || [])[1] || pad

const ledger = ler(join(AQUI, '..', 'context', 'ledger.md'))
const conta = (re) => (ledger.match(re) || []).length

const lanes = {
  'GPT-OSS (local)': conta(/GPT-OSS[- ]?120B/gi),
  'Coder 30B (local)': conta(/Coder 30B/gi),
  'Qwen 35B (local)': conta(/Qwen 35B/gi),
  'DeepSeek (nuvem barata)': conta(/DeepSeek/gi),
  'dono implementou direto': conta(/dono (colou|reescreveu|implementou)/gi),
}

const testes = (sh('npm test 2>&1').match(/Tests\s+(\d+) passed/) || [])[1] || 'nao medido'
const commits = sh('git rev-list --count HEAD').trim() || '?'

const l = (k, v) => console.log('  ' + String(k).padEnd(26) + v)

console.log('=== CUSTO EM NUVEM (opencode) ===')
l('custo acumulado', '$' + campo(/Total Cost\s+\$?([0-9.]+)/))
l('tokens de entrada', campo(/Input\s+([0-9.]+[MK]?)/))
l('tokens de saida', campo(/Output\s+([0-9.]+[MK]?)/))
l('leitura de cache', campo(/Cache Read\s+([0-9.]+[MK]?)/))

console.log('\n=== ONDE O TRABALHO CAIU (mencoes no ledger) ===')
for (const [k, v] of Object.entries(lanes)) l(k, v)

const local = lanes['GPT-OSS (local)'] + lanes['Coder 30B (local)'] + lanes['Qwen 35B (local)']
const total = local + lanes['dono implementou direto']
console.log('\n=== ENTREGA ===')
l('commits', commits)
l('testes verdes', testes)
if (total > 0) l('fatia em modelo local', Math.round((local / total) * 100) + '%')

console.log('\n=== LANES OCIOSAS ===')
const ociosas = Object.entries(lanes).filter(([k, v]) => v === 0 && !k.includes('dono')).map(([k]) => k)
l('sem uso nenhum', ociosas.length ? ociosas.join(', ') : 'nenhuma')
if (lanes['DeepSeek'] < 3) l('atencao', 'DeepSeek quase parado -- e a lane cloud barata, use antes de gastar a cara')
