#!/usr/bin/env node

// Portao de integracao: acha modulo escrito, testado e nunca ligado ao produto.
//
// Motivacao concreta (StockFlow, Fase 5, 2026-08-05): `lib/catalog-repo.ts` foi
// escrito com 9 funcoes, passou por revisao de tres agentes e ficou verde em 139
// testes -- sem um unico import em codigo de producao. A rota `POST /api/movements`
// respondia 500 em qualquer execucao fora do Vitest, porque as tabelas com FK
// nunca recebiam linha. Os testes passavam porque o proprio teste inseria os
// dados a mao. O defeito so apareceu na revisao final, depois de a fase inteira
// ter sido dada como pronta.
//
// `npm test` verde nao prova que o codigo esta ligado. Este script prova.

import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';

const EXTENSOES = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const IGNORADOS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage', '.code-review-graph', 'agent-team']);

/** Diretorios cujo conteudo e biblioteca: existe para ser importado por alguem. */
const DIRS_BIBLIOTECA = ['lib', 'src/lib', 'services', 'src/services', 'domain', 'src/domain'];

export function ehTeste(caminho) {
  const normalizado = caminho.split(sep).join('/');
  return /(^|\/)(tests?|__tests__|e2e|spec)\//.test(normalizado)
    || /\.(test|spec)\.[cm]?[jt]sx?$/.test(normalizado);
}

async function listarArquivos(raiz, atual = raiz, encontrados = []) {
  for (const entrada of await readdir(atual, { withFileTypes: true })) {
    if (entrada.name.startsWith('.') && entrada.name !== '.') continue;
    if (IGNORADOS.has(entrada.name)) continue;
    const caminho = join(atual, entrada.name);
    if (entrada.isDirectory()) await listarArquivos(raiz, caminho, encontrados);
    else if (EXTENSOES.has(extname(entrada.name))) encontrados.push(caminho);
  }
  return encontrados;
}

/**
 * Um modulo e considerado ligado quando algum arquivo de producao o menciona num
 * import/require/from. A comparacao e pelo nome do modulo sem extensao, o que
 * cobre caminho relativo (`./catalog-repo`), alias (`@/lib/catalog-repo`) e
 * import dinamico -- sem precisar resolver o resolver do bundler.
 */
export function referenciaModulo(conteudo, nomeModulo) {
  const escapado = nomeModulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const padrao = new RegExp(`(from|import|require)\\s*\\(?\\s*['"\`][^'"\`]*(^|/)${escapado}(\\.[cm]?[jt]sx?)?['"\`]`, 'm');
  return padrao.test(conteudo);
}

export async function encontrarOrfaos(raiz, { dirs = DIRS_BIBLIOTECA } = {}) {
  const arquivos = await listarArquivos(raiz);
  const producao = arquivos.filter((caminho) => !ehTeste(caminho));

  const prefixos = dirs.map((dir) => `${dir.split('/').join(sep)}${sep}`);
  const candidatos = arquivos.filter((caminho) => {
    const rel = relative(raiz, caminho);
    return prefixos.some((prefixo) => rel.startsWith(prefixo)) && !ehTeste(caminho);
  });

  const conteudos = new Map();
  for (const caminho of producao) conteudos.set(caminho, await readFile(caminho, 'utf8'));

  const orfaos = [];
  for (const candidato of candidatos) {
    const nome = basename(candidato, extname(candidato));
    if (nome === 'index') continue; // barrel: quem importa a pasta importa o index
    const ligado = producao.some((caminho) => caminho !== candidato && referenciaModulo(conteudos.get(caminho), nome));
    if (ligado) continue;

    // Distingue "ninguem usa" de "so o teste usa" — o segundo e o caso perigoso,
    // porque a suite fica verde enquanto o produto nao funciona.
    const testes = arquivos.filter(ehTeste);
    let usadoPorTeste = false;
    for (const teste of testes) {
      if (referenciaModulo(await readFile(teste, 'utf8'), nome)) { usadoPorTeste = true; break; }
    }
    orfaos.push({ arquivo: relative(raiz, candidato), usadoPorTeste });
  }
  return orfaos;
}

async function main(argv) {
  const raiz = resolve(argv.find((a) => !a.startsWith('--')) ?? process.cwd());
  const estrito = argv.includes('--strict');
  const orfaos = await encontrarOrfaos(raiz);

  if (orfaos.length === 0) {
    console.log('ok  integracao: todo modulo de biblioteca e importado por codigo de producao');
    return 0;
  }

  console.log(`ATENCAO  ${orfaos.length} modulo(s) sem import em codigo de producao:\n`);
  for (const { arquivo, usadoPorTeste } of orfaos) {
    console.log(`  ${arquivo}`);
    console.log(usadoPorTeste
      ? '    usado APENAS por teste — a suite fica verde e o produto nao usa este codigo'
      : '    nao usado por ninguem — codigo morto');
  }
  console.log('\nSe for intencional (utilitario de teste, script isolado), mova para fora dos');
  console.log('diretorios de biblioteca ou registre a excecao no ledger da rodada.');
  return estrito ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((codigo) => process.exit(codigo)).catch((erro) => {
    console.error(erro.message);
    process.exit(1);
  });
}
