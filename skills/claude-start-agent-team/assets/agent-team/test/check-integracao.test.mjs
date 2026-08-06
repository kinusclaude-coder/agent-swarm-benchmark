import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encontrarOrfaos, ehTeste, referenciaModulo } from '../scripts/check-integracao.mjs';

/** Reproduz a forma do defeito real do StockFlow: repo com um modulo so-teste. */
async function projetoFalso() {
  const raiz = await mkdtemp(join(tmpdir(), 'check-integracao-'));
  await mkdir(join(raiz, 'lib'), { recursive: true });
  await mkdir(join(raiz, 'app/api/produtos'), { recursive: true });
  await mkdir(join(raiz, 'tests'), { recursive: true });

  await writeFile(join(raiz, 'lib/dominio.ts'), 'export const dominio = 1;\n');
  await writeFile(join(raiz, 'lib/catalogo-repo.ts'), 'export function inserir() {}\n');
  await writeFile(join(raiz, 'lib/nunca-usado.ts'), 'export const nada = 1;\n');
  await writeFile(join(raiz, 'app/api/produtos/route.ts'), "import { dominio } from '@/lib/dominio';\nexport const GET = () => dominio;\n");
  // O teste importa o repo e insere os dados a mao — exatamente o padrao que
  // mantinha a suite verde com o produto quebrado.
  await writeFile(join(raiz, 'tests/http.test.ts'), "import { inserir } from '../lib/catalogo-repo';\ninserir();\n");
  return raiz;
}

test('acusa modulo importado apenas por teste e modulo sem uso nenhum', async () => {
  const raiz = await projetoFalso();
  try {
    const orfaos = await encontrarOrfaos(raiz);
    const porArquivo = Object.fromEntries(orfaos.map((o) => [o.arquivo.split('\\').join('/'), o]));

    assert.equal(orfaos.length, 2, `esperava 2 orfaos, veio: ${JSON.stringify(orfaos)}`);
    assert.equal(porArquivo['lib/catalogo-repo.ts'].usadoPorTeste, true, 'so-teste precisa ser sinalizado como tal');
    assert.equal(porArquivo['lib/nunca-usado.ts'].usadoPorTeste, false);
    assert.ok(!porArquivo['lib/dominio.ts'], 'modulo importado por rota nao e orfao');
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});

test('reconhece import por alias, caminho relativo e extensao explicita', () => {
  assert.ok(referenciaModulo("import { x } from '@/lib/catalog-repo';", 'catalog-repo'));
  assert.ok(referenciaModulo("import * as repo from './catalog-repo';", 'catalog-repo'));
  assert.ok(referenciaModulo("const r = require('../../lib/catalog-repo.js');", 'catalog-repo'));
  assert.ok(referenciaModulo("const r = await import('@/lib/catalog-repo');", 'catalog-repo'));
  // Nao pode casar por prefixo: `catalog-repo-legacy` e outro modulo.
  assert.ok(!referenciaModulo("import x from '@/lib/catalog-repo-legacy';", 'catalog-repo'));
  assert.ok(!referenciaModulo('// catalog-repo esta so no comentario', 'catalog-repo'));
});

test('classifica arquivos de teste por pasta e por sufixo', () => {
  assert.ok(ehTeste('tests/http.test.ts'));
  assert.ok(ehTeste('src/__tests__/util.ts'));
  assert.ok(ehTeste('lib/dominio.spec.ts'));
  assert.ok(!ehTeste('lib/dominio.ts'));
  assert.ok(!ehTeste('app/api/testemunho/route.ts'), 'nome que contem "teste" nao e pasta de teste');
});
