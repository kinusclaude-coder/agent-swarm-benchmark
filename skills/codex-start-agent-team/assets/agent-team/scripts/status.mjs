#!/usr/bin/env node

// Protocolo de status das lanes: formata, valida e registra o estado da rodada.
// Limite conhecido: uma skill nao altera o rodape nativo da UI do Codex/Claude.
// O canal oficial e a linha do protocolo nas mensagens de andamento + context/STATUS.md.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from './team.mjs';

const root = resolve(import.meta.dirname, '..');

export const ESTADOS = ['em andamento', 'teste', 'bloqueado', 'concluido'];
export const PROTOCOLO = 'TIME: <lane> | MODELO: <nome> | TAREFA: <resumo> | ETA: <estimativa> | ESTADO: <em andamento|teste|bloqueado|concluido>';
export const HISTORICO_VAZIO = 'sem atualizacao registrada';
export const ESTADO_VAZIO = 'sem lane registrada nesta rodada';

const HISTORICO_LIMITE = 50;
const CAMPO_LIMITE = 200;
const ESTADO_ALIASES = {
  'em andamento': 'em andamento',
  'em-andamento': 'em andamento',
  andamento: 'em andamento',
  teste: 'teste',
  testes: 'teste',
  bloqueado: 'bloqueado',
  bloqueada: 'bloqueado',
  concluido: 'concluido',
  'concluído': 'concluido',
  concluida: 'concluido',
  'concluída': 'concluido',
};

const LINHA = /^TIME:\s*(.+?)\s*\|\s*MODELO:\s*(.+?)\s*\|\s*TAREFA:\s*(.+?)\s*\|\s*ETA:\s*(.+?)\s*\|\s*ESTADO:\s*(.+?)\s*$/;

export function statusPath() {
  return process.env.AGENT_TEAM_STATUS_FILE
    ? resolve(process.cwd(), process.env.AGENT_TEAM_STATUS_FILE)
    : resolve(root, 'context/STATUS.md');
}

function now() {
  return process.env.AGENT_TEAM_NOW ?? new Date().toISOString();
}

export function normalizeEstado(estado) {
  const key = String(estado ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normalized = ESTADO_ALIASES[key];
  if (!normalized) throw new Error(`Estado invalido: "${estado ?? ''}". Use ${ESTADOS.join(' | ')}.`);
  return normalized;
}

// `estrito` separa escrita de leitura. Na escrita o campo longo e recusado, para
// o autor resumir. Na leitura ele e truncado: uma linha ja gravada acima do limite
// -- por versao anterior do script ou edicao manual -- nao pode derrubar `show`
// nem `set`, senao o arquivo mata a ferramenta que o mantem e o STATUS congela.
function campo(nome, valor, { estrito = true } = {}) {
  const texto = String(valor ?? '').trim().replace(/\s+/g, ' ');
  if (!texto) throw new Error(`${nome} e obrigatorio no status da lane.`);
  if (texto.includes('|')) throw new Error(`${nome} nao pode conter "|": o caractere separa os campos do protocolo.`);
  if (texto.length > CAMPO_LIMITE) {
    if (estrito) throw new Error(`${nome} passa de ${CAMPO_LIMITE} caracteres; resuma antes de publicar o status.`);
    return `${texto.slice(0, CAMPO_LIMITE - 1)}…`;
  }
  return texto;
}

export function formatStatusLine({ lane, modelo, tarefa, eta, estado }, opcoes = {}) {
  return [
    `TIME: ${campo('lane', lane, opcoes)}`,
    `MODELO: ${campo('modelo', modelo, opcoes)}`,
    `TAREFA: ${campo('tarefa', tarefa, opcoes)}`,
    `ETA: ${campo('eta', eta, opcoes)}`,
    `ESTADO: ${normalizeEstado(estado)}`,
  ].join(' | ');
}

export function parseStatusLine(line) {
  const match = LINHA.exec(String(line ?? '').trim());
  if (!match) return null;
  const [, lane, modelo, tarefa, eta, estado] = match;
  return { lane, modelo, tarefa, eta, estado: normalizeEstado(estado) };
}

export function upsertLane(entries, entry) {
  const proxima = { ...entry, estado: normalizeEstado(entry.estado) };
  const alvo = campo('lane', entry.lane).toLowerCase();
  const atual = entries.filter((item) => item.lane.toLowerCase() !== alvo);
  const posicao = entries.findIndex((item) => item.lane.toLowerCase() === alvo);
  if (posicao === -1) return [...entries, proxima];
  atual.splice(posicao, 0, proxima);
  return atual;
}

export function parseStatus(text) {
  const linhas = String(text ?? '').split('\n');
  const entries = [];
  const historico = [];
  let secao = '';
  for (const linha of linhas) {
    if (/^##\s+Estado atual\s*$/.test(linha)) { secao = 'estado'; continue; }
    if (/^##\s+Historico\s*$/.test(linha)) { secao = 'historico'; continue; }
    if (/^##\s/.test(linha)) { secao = ''; continue; }
    if (secao === 'estado') {
      const entry = parseStatusLine(linha);
      if (entry) entries.push(entry);
    } else if (secao === 'historico' && linha.startsWith('- ')) {
      const item = linha.slice(2).trim();
      if (item && item !== HISTORICO_VAZIO) historico.push(item);
    }
  }
  return { entries, historico };
}

export function renderStatus({ entries = [], historico = [], timestamp }) {
  if (!timestamp) throw new Error('timestamp e obrigatorio para renderizar o status.');
  // Renderizacao e leitura: tolera o que ja esta gravado em vez de recusar.
  const estado = entries.length ? entries.map((item) => formatStatusLine(item, { estrito: false })).join('\n') : ESTADO_VAZIO;
  const registro = (historico.length ? historico : [HISTORICO_VAZIO]).map((item) => `- ${item}`).join('\n');
  return `# Status das lanes

Atualizado em: ${timestamp}

Protocolo obrigatorio de andamento (uma linha por lane, publicada tambem nas mensagens do agente):

\`\`\`text
${PROTOCOLO}
\`\`\`

Uma skill nao consegue alterar o rodape nativo da interface do Codex ou do Claude. Este arquivo e
as mensagens de andamento sao o canal oficial de status. Leia com \`node scripts/status.mjs show\`
e escreva com \`node scripts/status.mjs set\`. Nao registre segredos, prompts brutos nem caminhos
com dados sensiveis aqui.

## Estado atual

\`\`\`text
${estado}
\`\`\`

## Historico

${registro}
`;
}

async function readStatusFile(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

function entryFromFlags(flags) {
  for (const flag of ['--lane', '--modelo', '--tarefa', '--eta', '--estado']) {
    if (typeof flags[flag] !== 'string') throw new Error(`${flag} e obrigatorio. Formato: ${PROTOCOLO}`);
  }
  return {
    lane: flags['--lane'],
    modelo: flags['--modelo'],
    tarefa: flags['--tarefa'],
    eta: flags['--eta'],
    estado: flags['--estado'],
  };
}

export async function setStatus(flags) {
  const entry = entryFromFlags(flags);
  const linha = formatStatusLine(entry);
  const path = statusPath();
  const timestamp = now();
  const atual = parseStatus(await readStatusFile(path));
  const entries = upsertLane(atual.entries, entry);
  const historico = [...atual.historico, `${timestamp} — ${linha}`].slice(-HISTORICO_LIMITE);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, renderStatus({ entries, historico, timestamp }));
  console.log(linha);
}

export function printStatusLine(flags) {
  console.log(formatStatusLine(entryFromFlags(flags)));
}

async function show(flags) {
  const path = statusPath();
  const texto = await readStatusFile(path);
  if (!texto) {
    console.error(`Erro: ${path} ainda nao existe. Rode "node scripts/status.mjs set ..." na primeira atualizacao.`);
    process.exitCode = 1;
    return;
  }
  const { entries } = parseStatus(texto);
  const alvo = typeof flags['--lane'] === 'string' ? flags['--lane'].trim().toLowerCase() : null;
  const filtradas = alvo ? entries.filter((item) => item.lane.toLowerCase() === alvo) : entries;
  if (flags['--json']) {
    console.log(JSON.stringify(filtradas, null, 2));
    return;
  }
  if (!filtradas.length) {
    console.log(ESTADO_VAZIO);
    return;
  }
  console.log(filtradas.map(formatStatusLine).join('\n'));
}

function usage() {
  console.log(`Uso:
  node scripts/status.mjs set --lane <lane> --modelo <nome> --tarefa <resumo> --eta <estimativa> --estado <${ESTADOS.join('|')}>
  node scripts/status.mjs line --lane ... (mesmos campos; so imprime a linha, nao grava)
  node scripts/status.mjs show [--lane <lane>] [--json]

Formato: ${PROTOCOLO}
Arquivo: context/STATUS.md (AGENT_TEAM_STATUS_FILE substitui o caminho).
Skills nao alteram o rodape nativo da UI do Codex/Claude: publique a linha na mensagem de andamento.`);
}

async function main(argv) {
  const { positionals, flags } = parseArgs(argv);
  const [command] = positionals;
  if (!command || command === 'help' || flags['--help']) return usage();
  if (command === 'set') return setStatus(flags);
  if (command === 'line') return printStatusLine(flags);
  if (command === 'show') return show(flags);
  throw new Error(`Comando desconhecido: ${command}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Erro: ${error.message}`);
    process.exitCode = 1;
  });
}
