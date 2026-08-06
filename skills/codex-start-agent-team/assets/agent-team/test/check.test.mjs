import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AMARELO, VERDE, VERMELHO,
  checarDono, checarMemoriaDaRodada, codigoDeSaida, formatar, pior,
} from '../scripts/check.mjs';

test('pior nivel domina o resultado agregado', () => {
  assert.equal(pior([{ nivel: VERDE }, { nivel: VERDE }]), VERDE);
  assert.equal(pior([{ nivel: VERDE }, { nivel: AMARELO }]), AMARELO);
  assert.equal(pior([{ nivel: AMARELO }, { nivel: VERMELHO }, { nivel: VERDE }]), VERMELHO);
  assert.equal(pior([]), VERDE);
});

test('modo estrito transforma amarelo em bloqueio, normal nao', () => {
  assert.equal(codigoDeSaida(VERDE), 0);
  assert.equal(codigoDeSaida(AMARELO), 0);
  assert.equal(codigoDeSaida(AMARELO, { estrito: true }), 1, 'handoff nao pode passar com ambiente degradado');
  assert.equal(codigoDeSaida(VERMELHO), 1);
  assert.equal(codigoDeSaida(VERMELHO, { estrito: true }), 1);
});

test('formatar deixa o nivel legivel na primeira coluna', () => {
  const texto = formatar([
    { nome: 'a', nivel: VERDE, detalhe: 'tudo certo' },
    { nome: 'b', nivel: VERMELHO, detalhe: 'quebrado' },
  ]);
  assert.match(texto, /^ok\s+a: tudo certo$/m);
  assert.match(texto, /^FALHA\s+b: quebrado$/m);
});

test('dono ausente ou sem campo owner e vermelho', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'check-dono-'));
  try {
    assert.equal((await checarDono(raiz)).nivel, VERMELHO, 'sem OWNER.md nenhuma lane pode comecar');

    await mkdir(join(raiz, 'agent-team/context'), { recursive: true });
    await writeFile(join(raiz, 'agent-team/context/OWNER.md'), '# Dono\n\nsem campo\n');
    assert.equal((await checarDono(raiz)).nivel, VERMELHO);

    await writeFile(join(raiz, 'agent-team/context/OWNER.md'), '# Dono\n\n- owner: claude\n- mode: qualidade\n');
    const resultado = await checarDono(raiz);
    assert.equal(resultado.nivel, VERDE);
    assert.equal(resultado.detalhe, 'claude');
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});

test('STATUS.md ou ledger.md vazio e vermelho', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'check-memoria-'));
  try {
    await mkdir(join(raiz, 'agent-team/context'), { recursive: true });
    assert.equal((await checarMemoriaDaRodada(raiz)).nivel, VERMELHO, 'arquivos ausentes');

    await writeFile(join(raiz, 'agent-team/context/STATUS.md'), '');
    await writeFile(join(raiz, 'agent-team/context/ledger.md'), '');
    const vazio = await checarMemoriaDaRodada(raiz);
    assert.equal(vazio.nivel, VERMELHO);
    assert.match(vazio.detalhe, /vazio|ausente/);
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});
