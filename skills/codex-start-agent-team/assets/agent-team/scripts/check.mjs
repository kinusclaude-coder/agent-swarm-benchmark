#!/usr/bin/env node

// Portao de pre-voo: mede o ambiente da rodada em vez de supor.
//
// Especificado em PREFLIGHT.md secao 3.3 e nunca implementado ate aqui. A conta
// de nao existir, medida no StockFlow em 2026-08-05: o STATUS.md ficou quatro
// rodadas desatualizado sem ninguem notar, o lint estava quebrado enquanto o
// dono declarava "lint limpo", o Coder 30B rodava com 8192 de contexto contra
// 32768 declarado, e o grafo CRG estava sem embeddings -- tudo descoberto no
// meio do trabalho, um de cada vez, obrigando a refazer decisoes ja tomadas.
//
// verde    = medido e correto
// amarelo  = degradado; da para trabalhar sabendo do limite
// vermelho = trabalhar assim produz retrabalho ou entrega falsa
//
// `--strict` (handoff, troca de dono) transforma amarelo em bloqueio.

import { execFile } from 'node:child_process';
import { readFile, access } from 'node:fs/promises';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import process from 'node:process';

const exec = promisify(execFile);

export const VERDE = 'verde';
export const AMARELO = 'amarelo';
export const VERMELHO = 'vermelho';

const ORDEM = { [VERDE]: 0, [AMARELO]: 1, [VERMELHO]: 2 };

/** Pior nivel entre os resultados: e ele que decide o codigo de saida. */
export function pior(resultados) {
  return resultados.reduce((acc, r) => (ORDEM[r.nivel] > ORDEM[acc] ? r.nivel : acc), VERDE);
}

/** Traduz o pior nivel em codigo de saida, considerando o modo estrito. */
export function codigoDeSaida(nivel, { estrito = false } = {}) {
  if (nivel === VERMELHO) return 1;
  if (nivel === AMARELO) return estrito ? 1 : 0;
  return 0;
}

const ok = (nome, detalhe) => ({ nome, nivel: VERDE, detalhe });
const aviso = (nome, detalhe) => ({ nome, nivel: AMARELO, detalhe });
const falha = (nome, detalhe) => ({ nome, nivel: VERMELHO, detalhe });

async function comando(cmd, args, opcoes = {}) {
  const { stdout } = await exec(cmd, args, { timeout: 60_000, ...opcoes });
  return stdout.trim();
}

async function existe(caminho) {
  try { await access(caminho); return true; } catch { return false; }
}

// --------------------------------------------------------------------------
// Checagens
// --------------------------------------------------------------------------

export async function checarGrafo(raiz) {
  const nome = 'grafo (code-review-graph)';
  let saida;
  try {
    saida = await comando('uvx', ['code-review-graph', 'status'], { cwd: raiz, timeout: 120_000 });
  } catch {
    return aviso(nome, 'nao respondeu; sem grafo a revisao cai para leitura de arquivo (mais tokens)');
  }
  const commit = /Built at commit:\s*([0-9a-f]+)/i.exec(saida)?.[1];
  const nos = Number(/Nodes:\s*(\d+)/i.exec(saida)?.[1] ?? 0);
  if (!commit || nos === 0) return falha(nome, 'grafo vazio ou ilegivel; rode: uvx code-review-graph build');

  const head = await comando('git', ['rev-parse', 'HEAD'], { cwd: raiz });
  if (!head.startsWith(commit) && !commit.startsWith(head.slice(0, commit.length))) {
    return aviso(nome, `grafo no commit ${commit.slice(0, 7)}, HEAD em ${head.slice(0, 7)}; rode: uvx code-review-graph update`);
  }
  return ok(nome, `${nos} nos, no HEAD`);
}

export async function checarHook(raiz) {
  const nome = 'hook de atualizacao do grafo';
  let hooksPath = '';
  try { hooksPath = await comando('git', ['config', 'core.hooksPath'], { cwd: raiz }); } catch { /* nao configurado */ }
  if (hooksPath !== '.githooks') {
    return aviso(nome, 'core.hooksPath nao aponta para .githooks; o grafo so atualiza manualmente');
  }
  const hook = resolve(raiz, '.githooks/post-commit');
  if (!(await existe(hook))) return aviso(nome, '.githooks/post-commit ausente');
  const conteudo = await readFile(hook, 'utf8');
  // O hook antigo testava `command -v code-review-graph`, sempre falso: o binario
  // so existe via uvx. O bloco inteiro era pulado em todo commit, em silencio.
  if (!conteudo.includes('uvx')) return falha(nome, 'hook nao usa uvx; nunca vai rodar (o binario nao esta no PATH)');
  return ok(nome, 'versionado e usando uvx');
}

export async function checarLanesLocais({ baseUrl = 'http://127.0.0.1:1234' } = {}) {
  const nome = 'lanes locais (LM Studio)';
  try {
    const resposta = await fetch(`${baseUrl}/v1/models`, { signal: AbortSignal.timeout(5_000) });
    if (!resposta.ok) return aviso(nome, `respondeu ${resposta.status}`);
    const dados = await resposta.json();
    const modelos = (dados?.data ?? []).map((m) => m.id);
    if (modelos.length === 0) return aviso(nome, 'nenhum modelo disponivel; use carregar-modelos-locais.mjs');
    // `/v1/models` lista o que existe no disco, nao o que esta carregado em RAM.
    // Para saber o que esta carregado e com qual contexto: `lms ps`.
    return ok(nome, `respondendo, ${modelos.length} modelo(s) disponivel(is); confira o carregado com: lms ps`);
  } catch {
    return aviso(nome, 'nao respondeu; so lanes cloud disponiveis');
  }
}

export async function checarDono(raiz) {
  const nome = 'dono da rodada';
  const caminho = resolve(raiz, 'agent-team/context/OWNER.md');
  if (!(await existe(caminho))) return falha(nome, 'OWNER.md ausente; nenhuma lane pode comecar sem dono');
  const texto = await readFile(caminho, 'utf8');
  const dono = /^-\s*owner:\s*(\S+)/m.exec(texto)?.[1];
  if (!dono) return falha(nome, 'OWNER.md sem campo owner');
  return ok(nome, dono);
}

export async function checarMemoriaDaRodada(raiz) {
  const nome = 'STATUS.md e ledger.md';
  const problemas = [];
  for (const arquivo of ['agent-team/context/STATUS.md', 'agent-team/context/ledger.md']) {
    const caminho = resolve(raiz, arquivo);
    if (!(await existe(caminho))) { problemas.push(`${arquivo} ausente`); continue; }
    const conteudo = (await readFile(caminho, 'utf8')).trim();
    if (conteudo.length < 40) problemas.push(`${arquivo} vazio`);
  }
  if (problemas.length) return falha(nome, problemas.join('; '));

  // O STATUS precisa ser LEGIVEL pela propria ferramenta. Ja aconteceu de uma
  // linha longa gravada derrubar `status.mjs show` e `set` ao mesmo tempo.
  try {
    await comando('node', [resolve(raiz, 'agent-team/scripts/status.mjs'), 'show'], { cwd: raiz });
  } catch (erro) {
    return falha(nome, `status.mjs show falhou: ${String(erro.message).split('\n')[0]}`);
  }
  return ok(nome, 'presentes e legiveis pela ferramenta');
}

export async function checarGit(raiz) {
  const nome = 'git';
  try {
    const branch = await comando('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: raiz });
    const sujo = await comando('git', ['status', '--short'], { cwd: raiz });
    const linhas = sujo ? sujo.split('\n').length : 0;
    if (linhas > 0) return aviso(nome, `branch ${branch}, ${linhas} arquivo(s) nao commitado(s)`);
    return ok(nome, `branch ${branch}, working tree limpa`);
  } catch {
    return falha(nome, 'nao e um repositorio git');
  }
}

export async function checarIntegracao(raiz) {
  const nome = 'integracao (modulo sem import em producao)';
  try {
    const { encontrarOrfaos } = await import('./check-integracao.mjs');
    const orfaos = await encontrarOrfaos(raiz);
    if (orfaos.length === 0) return ok(nome, 'todo modulo de biblioteca esta ligado');
    const soTeste = orfaos.filter((o) => o.usadoPorTeste).map((o) => o.arquivo);
    const detalhe = orfaos.map((o) => o.arquivo).join(', ');
    // "usado so por teste" e o caso caro: a suite fica verde com o produto quebrado.
    return soTeste.length ? falha(nome, `usado apenas por teste: ${soTeste.join(', ')}`) : aviso(nome, `sem uso: ${detalhe}`);
  } catch (erro) {
    return aviso(nome, `nao verificado: ${erro.message}`);
  }
}

/**
 * Baseline medido. Fica atras de flag porque roda a suite inteira -- mas e
 * exatamente o passo que, quando pulado, produz relatorio de "tudo verde"
 * baseado em suposicao.
 */
export async function checarBaseline(raiz) {
  const resultados = [];
  const alvos = [
    ['tsc', ['npx', ['tsc', '--noEmit']]],
    ['lint', ['npm', ['run', 'lint']]],
    ['testes', ['npm', ['test']]],
  ];
  for (const [nome, [cmd, args]] of alvos) {
    try {
      await exec(cmd, args, { cwd: raiz, timeout: 600_000 });
      resultados.push(ok(`baseline: ${nome}`, 'limpo'));
    } catch (erro) {
      const saida = `${erro.stdout ?? ''}${erro.stderr ?? ''}`.split('\n').filter(Boolean).slice(-2).join(' | ');
      resultados.push(falha(`baseline: ${nome}`, saida.slice(0, 200) || 'falhou'));
    }
  }
  return resultados;
}

// --------------------------------------------------------------------------

const SIMBOLO = { [VERDE]: 'ok      ', [AMARELO]: 'ATENCAO ', [VERMELHO]: 'FALHA   ' };

export function formatar(resultados) {
  return resultados.map((r) => `${SIMBOLO[r.nivel]}${r.nome}: ${r.detalhe}`).join('\n');
}

async function main(argv) {
  const estrito = argv.includes('--strict');
  const comBaseline = argv.includes('--baseline');
  const raiz = resolve(argv.find((a) => !a.startsWith('--')) ?? process.cwd());

  const resultados = await Promise.all([
    checarDono(raiz),
    checarMemoriaDaRodada(raiz),
    checarGit(raiz),
    checarGrafo(raiz),
    checarHook(raiz),
    checarLanesLocais(),
    checarIntegracao(raiz),
  ]);

  if (comBaseline) resultados.push(...(await checarBaseline(raiz)));

  console.log(formatar(resultados));

  const nivel = pior(resultados);
  const codigo = codigoDeSaida(nivel, { estrito });
  console.log(`\npior nivel: ${nivel}${estrito ? ' (modo estrito)' : ''}`);
  if (!comBaseline) console.log('baseline nao medido — rode com --baseline antes de afirmar que testes/lint estao limpos');
  return codigo;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((c) => process.exit(c)).catch((e) => { console.error(e.message); process.exit(1); });
}
