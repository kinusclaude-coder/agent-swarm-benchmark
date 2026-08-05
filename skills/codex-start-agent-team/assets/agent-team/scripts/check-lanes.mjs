#!/usr/bin/env node
// Verifica se cada modelo referenciado pelo preset ativo do enxame RESPONDE.
//
// Por que isto existe: o ROUTING.md ja prescrevia "Explorer -> Qwen 35B", esta
// no git e em toda copia do kit -- e mesmo assim quatro dos seis agentes do OMO
// apontaram para `glm-5.2-highspeed` durante fases inteiras. Esse modelo nao
// estava no plano da conta, entao cada chamada devolvia erro de API e o enxame
// caia calado para as duas lanes que sobravam.
//
// Documento nao impede esse bug: ninguem le o ROUTING.md antes de cada rodada, e
// a falha nao aparece na tela de quem esta trabalhando. So uma verificacao que
// EXECUTA pega isso. E o mesmo formato do bootstrap-crg.sh: instala, verifica,
// avisa alto.
//
// Uso:  node agent-team/scripts/check-lanes.mjs
// Saida: 0 se todos os modelos do preset respondem; 1 se algum falhar.

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const HOME = homedir()
const PRESETS = join(HOME, '.config/opencode/oh-my-opencode-slim.json')
const AUTH = join(HOME, '.local/share/opencode/auth.json')
const TIMEOUT_MS = 45_000

// Endpoint por provider. Chave = prefixo do modelo em `provider/modelo`.
const PROVIDERS = {
  lmstudio: {
    url: 'http://127.0.0.1:1234/v1/chat/completions',
    key: () => 'lm-studio', // LM Studio ignora, mas o header precisa existir
    dica: 'LM Studio nao esta rodando em 127.0.0.1:1234, ou o modelo nao foi baixado.',
  },
  deepseek: {
    url: 'https://api.deepseek.com/chat/completions',
    key: () => credencial('deepseek') || process.env.DEEPSEEK_API_KEY,
    dica: 'DEEPSEEK_API_KEY ausente. Se mora no ~/.zshrc, script nao-interativo NAO a enxerga.',
  },
  'zai-coding-plan': {
    url: 'https://api.z.ai/api/coding/paas/v4/chat/completions',
    key: () => credencial('zai-coding-plan') || process.env.ZAI_API_KEY,
    dica: 'Credencial ausente, ou o modelo nao esta incluido no plano da conta.',
  },
}

function lerJson(caminho) {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'))
  } catch {
    return null
  }
}

function credencial(providerId) {
  const auth = lerJson(AUTH)
  const entrada = auth?.[providerId]
  return typeof entrada?.key === 'string' ? entrada.key : null
}

// Devolve [{ agente, provider, modelo }] a partir do preset ativo.
function lanesDoPresetAtivo() {
  const cfg = lerJson(PRESETS)
  if (!cfg) throw new Error(`nao consegui ler ${PRESETS}`)
  const nome = cfg.preset
  const preset = cfg.presets?.[nome]
  if (!preset) throw new Error(`preset ativo "${nome}" nao existe em presets`)

  const lanes = []
  for (const [agente, conf] of Object.entries(preset)) {
    const ref = conf?.model
    if (typeof ref !== 'string' || !ref.includes('/')) continue
    const corte = ref.indexOf('/')
    lanes.push({ agente, provider: ref.slice(0, corte), modelo: ref.slice(corte + 1), ref })
  }
  return { nome, lanes }
}

async function testar({ provider, modelo }) {
  const p = PROVIDERS[provider]
  if (!p) return { ok: false, motivo: `provider "${provider}" desconhecido por este check` }

  const chave = p.key()
  if (!chave) return { ok: false, motivo: 'sem credencial configurada', dica: p.dica }

  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const r = await fetch(p.url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
      // O orcamento precisa ser folgado, e a resposta precisa ter CONTEUDO.
      //
      // Modelos de raciocinio (qwen3.6-35b-a3b, por exemplo) gastam centenas de
      // tokens pensando antes de escrever a primeira palavra. Com max_tokens
      // baixo eles devolvem `content: ""` e `finish_reason: "length"` -- sem
      // erro nenhum. Medido: 199 tokens de raciocinio e conteudo vazio com
      // max_tokens 200; so com 2000 a resposta aparece.
      //
      // Uma lane assim esta viva para quem so olha o status HTTP, e inutil para
      // quem espera texto. Por isso conferimos o conteudo, nao so a ausencia
      // de erro.
      body: JSON.stringify({
        model: modelo,
        messages: [{ role: 'user', content: 'Responda apenas com a palavra OK.' }],
        max_tokens: 2000,
      }),
    })
    const corpo = await r.json().catch(() => null)
    if (corpo?.error) {
      const msg = corpo.error.message || JSON.stringify(corpo.error)
      return { ok: false, motivo: msg.slice(0, 120), dica: p.dica }
    }
    if (!r.ok) return { ok: false, motivo: `HTTP ${r.status}`, dica: p.dica }

    const escolha = corpo?.choices?.[0]
    const texto = (escolha?.message?.content ?? '').trim()
    if (!texto) {
      const raciocinio = corpo?.usage?.completion_tokens_details?.reasoning_tokens
      const detalhe = raciocinio
        ? `respondeu vazio; gastou ${raciocinio} tokens em raciocinio (finish=${escolha?.finish_reason})`
        : `respondeu vazio (finish=${escolha?.finish_reason})`
      return { ok: false, motivo: detalhe, dica: 'Modelo de raciocinio precisa de orcamento de tokens maior.' }
    }
    return { ok: true }
  } catch (e) {
    const motivo = e.name === 'AbortError' ? `sem resposta em ${TIMEOUT_MS / 1000}s` : String(e.message || e)
    return { ok: false, motivo, dica: p.dica }
  } finally {
    clearTimeout(t)
  }
}

// Lanes cloud declaradas em config/agents.json e que NAO aparecem no preset do
// opencode. Sem isto, uma lane declarada e sem credencial passa despercebida --
// foi o que aconteceu com o DeepSeek: US$5 de credito parado, a chave so
// legivel em shell interativo, e ninguem soube por um dia inteiro. O preset
// cobre o enxame; o agents.json cobre o que o dono chama direto.
function lanesDeclaradasForaDoPreset(jaNoPreset) {
  const aqui = new URL(".", import.meta.url).pathname
  const cfg = lerJson(join(aqui, "..", "config", "agents.json"))
  const fora = []
  for (const [apelido, a] of Object.entries(cfg?.cloudAgents ?? {})) {
    if (!a?.model) continue
    const provider = apelido === "glm" ? "zai-coding-plan" : apelido
    if (!PROVIDERS[provider]) continue
    const ref = provider + "/" + a.model
    if (jaNoPreset.has(ref)) continue
    fora.push({ agente: apelido + " (agents.json)", provider, modelo: a.model, ref })
  }
  return fora
}

const { nome, lanes } = lanesDoPresetAtivo()
lanes.push(...lanesDeclaradasForaDoPreset(new Set(lanes.map((l) => l.ref))))
console.log(`Preset ativo: ${nome}  (${lanes.length} lanes)\n`)

// Modelos repetidos entre agentes sao testados uma vez so.
const unicos = [...new Set(lanes.map((l) => l.ref))]
const porRef = (ref) => lanes.find((x) => x.ref === ref)

// Local e testado EM FILA, de proposito.
//
// Se os modelos ja estiverem residentes (`lms load`), o LM Studio atende varios
// em paralelo sem problema -- medido: tres modelos, tres pedidos simultaneos,
// zero erro. Mas quando eles sobem sob demanda (JIT), a configuracao padrao
// mantem um unico modelo carregado por vez (unloadPreviousJITModelOnLoad), e
// pedidos simultaneos para modelos diferentes se despejam e devolvem HTTP 500.
//
// Este check precisa dar o mesmo veredito em qualquer maquina, inclusive numa
// que nao tenha nada pre-carregado. Em fila custa alguns segundos a mais e
// nunca produz falso "QUEBRADO" -- a versao paralela produziu dois.
const locais = unicos.filter((r) => r.startsWith('lmstudio/'))
const remotos = unicos.filter((r) => !r.startsWith('lmstudio/'))

const veredito = new Map()
for (const [ref, v] of await Promise.all(remotos.map(async (r) => [r, await testar(porRef(r))]))) {
  veredito.set(ref, v)
}
for (const ref of locais) {
  veredito.set(ref, await testar(porRef(ref)))
}

// --- contexto realmente carregado vs declarado em config/agents.json ---------
//
// Nao basta a lane responder: ela precisa do contexto que o kit declara. O
// `gpt` ja declarou 131072 em agents.json enquanto rodava com 8192 -- 16x de
// diferenca, invisivel, porque nada comparava os dois numeros. E a config de
// carga do LM Studio NAO sobrevive a um restart: sem esta checagem, tudo volta
// para 8192 em silencio.
async function contextosCarregados() {
  try {
    const r = await fetch('http://127.0.0.1:1234/api/v0/models', { signal: AbortSignal.timeout(8000) })
    const j = await r.json()
    return new Map(j.data.filter((m) => m.state === 'loaded').map((m) => [m.id, m.loaded_context_length]))
  } catch {
    return new Map()
  }
}

function contextosDeclarados() {
  const aqui = new URL('.', import.meta.url).pathname
  const cfg = lerJson(join(aqui, '..', 'config', 'agents.json'))
  const mapa = new Map()
  for (const a of Object.values(cfg?.localAgents ?? {})) {
    if (a?.model && Number.isFinite(a.contextLength)) mapa.set(a.model, a.contextLength)
  }
  return mapa
}

const carregado = await contextosCarregados()
const declarado = contextosDeclarados()
const curtos = []
for (const l of lanes) {
  if (l.provider !== 'lmstudio') continue
  const esperado = declarado.get(l.modelo)
  const real = carregado.get(l.modelo)
  if (esperado && real && real < esperado) curtos.push({ ...l, esperado, real })
}

let quebrados = 0
for (const l of lanes) {
  const v = veredito.get(l.ref)
  if (v.ok) {
    console.log(`  ok        ${l.agente.padEnd(13)} ${l.ref}`)
  } else {
    quebrados++
    console.log(`  QUEBRADO  ${l.agente.padEnd(13)} ${l.ref}`)
    console.log(`            -> ${v.motivo}`)
    if (v.dica) console.log(`            -> ${v.dica}`)
  }
}

if (curtos.length > 0) {
  console.log('\nContexto abaixo do declarado em config/agents.json:')
  for (const c of curtos) {
    console.log(`  ${c.agente.padEnd(13)} ${c.modelo}`)
    console.log(`                carregado ${c.real}, declarado ${c.esperado}`)
  }
  console.log('\nA config de carga do LM Studio nao sobrevive a restart -- provavelmente')
  console.log('foi isso. Reaplique com:')
  console.log('  node agent-team/scripts/carregar-modelos-locais.mjs')
}

if (quebrados > 0) {
  console.log(`\n${quebrados} lane(s) do enxame nao respondem.`)
  console.log('Enquanto isso durar, o orquestrador cai calado nas lanes que sobram')
  console.log('e o roteamento do ROUTING.md nao acontece. Corrija o preset em:')
  console.log(`  ${PRESETS}`)
  process.exit(1)
}

if (curtos.length > 0) process.exit(1)

console.log('\nTodas as lanes respondem, com o contexto declarado.')
