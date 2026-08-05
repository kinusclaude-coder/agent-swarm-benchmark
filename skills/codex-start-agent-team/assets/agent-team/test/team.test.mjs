import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chooseRoute, normalizeRisk, parseOwner, renderOwner, renderHandoff, parseArgs } from '../scripts/team.mjs';

const root = resolve(import.meta.dirname, '..');

test('risco e obrigatorio e validado', () => {
  assert.throws(() => chooseRoute('Renomear campos'), /risk e obrigatorio/);
  assert.throws(() => chooseRoute('Renomear campos', { risk: 'talvez' }), /Risco invalido/);
  assert.equal(normalizeRisk('critico'), 'critical');
  assert.equal(normalizeRisk('medio'), 'medium');
});

test('rotas criticas vao para GPT-OSS e o autor nao se revisa', () => {
  const route = chooseRoute('Corrigir race condition no pagamento em producao', { risk: 'critico' });
  assert.equal(route.owner, 'codex');
  assert.equal(route.target, 'gpt');
  assert.equal(route.requireTests, true);
  assert.equal(route.requiresSecondReview, true);
  assert.deepEqual(route.secondReview, ['claude-juiz']);
  assert.equal(route.secondReview.includes(route.target), false);
});

test('risco critico sem cloud usa segunda leitura local registrada', () => {
  const route = chooseRoute('Corrigir bug de autenticacao', { risk: 'critico', cloudAllowed: false });
  assert.equal(route.requiresSecondReview, true);
  assert.deepEqual(route.secondReview, ['qwen']);
  assert.ok(route.notes.some((note) => note.includes('sem cloud')));
});

test('dominio critico eleva o risco declarado', () => {
  const route = chooseRoute('Ajustar fluxo de pagamento', { risk: 'baixo' });
  assert.equal(route.declaredRisk, 'low');
  assert.equal(route.risk, 'critical');
  assert.equal(route.requiresSecondReview, true);
});

test('risco alto pede segunda revisao do GPT-OSS', () => {
  const route = chooseRoute('Renomear campos e atualizar fixtures', { risk: 'alto' });
  assert.equal(route.target, 'coder');
  assert.deepEqual(route.secondReview, ['gpt']);
});

test('tarefas de contexto amplo escalam para GLM', () => {
  assert.equal(chooseRoute('Planejar uma arquitetura ampla para monorepo com multiplos servicos', { risk: 'medio' }).target, 'glm');
});

test('reparo apos falhas repetidas usa o especialista Next', () => {
  assert.equal(chooseRoute('Bug com falhas repetidas de teste; preciso de repair', { risk: 'medio' }).target, 'next');
});

test('tarefas mecanicas usam o executor economico e sempre exigem testes', () => {
  const route = chooseRoute('Renomear campos e atualizar fixtures', { risk: 'baixo' });
  assert.equal(route.target, 'coder');
  assert.equal(route.requireTests, true);
});

test('UX permanece com Codex e acrescenta revisao visual sem dispensar testes', () => {
  const route = chooseRoute('Revisar UX, acessibilidade e screenshot da tela', { risk: 'baixo' });
  assert.equal(route.target, 'codex');
  assert.equal(route.visualReview, true);
  assert.equal(route.requireTests, true);
});

test('cloud proibida remove rotas cloud e troca contexto amplo para GPT-OSS', () => {
  const route = chooseRoute('Planejar arquitetura ampla para monorepo', { risk: 'medio', cloudAllowed: false });
  assert.equal(route.target, 'gpt');
  assert.equal(route.fallbacks.includes('glm'), false);
  assert.equal(route.fallbacks.includes('claude-lane'), false);
  assert.equal(route.deepseek.allowed, false);
});

test('Codex em vermelho transfere a rodada para GLM/OMO', () => {
  const route = chooseRoute('Renomear campos', { risk: 'baixo', capacityMode: 'red' });
  assert.equal(route.owner, 'glm-omo');
  assert.equal(route.ownerMode, 'preservacao');
  assert.equal(route.codexSubagents, false);
});

test('vermelho sem cloud entrega a rodada ao fluxo local', () => {
  const route = chooseRoute('Revisar UX da listagem', { risk: 'baixo', capacityMode: 'red', cloudAllowed: false });
  assert.equal(route.owner, 'gpt-oss-local');
  assert.equal(route.ownerMode, 'contingencia');
  assert.equal(route.target, 'gpt');
});

test('amarelo mantem Codex dono mas fecha novos subagentes', () => {
  const route = chooseRoute('Triar logs de erro', { risk: 'baixo', capacityMode: 'yellow' });
  assert.equal(route.owner, 'codex');
  assert.equal(route.codexSubagents, false);
  assert.ok(route.notes.some((note) => note.includes('subagentes Codex')));
});

test('capacityMode e cloudAllowed invalidos falham cedo', () => {
  assert.throws(() => chooseRoute('Tarefa', { risk: 'baixo', capacityMode: 'laranja' }), /capacityMode/);
  assert.throws(() => chooseRoute('Tarefa', { risk: 'baixo', cloudAllowed: 'sim' }), /cloudAllowed/);
  assert.throws(() => chooseRoute('Tarefa', { risk: 'baixo', deepseekBudgetLeftUsd: -1 }), /deepseekBudgetLeftUsd/);
  assert.throws(() => chooseRoute('Tarefa', { risk: 'baixo', currentOwner: 'claude-lane' }), /Dono atual invalido/);
});

test('DeepSeek sai da rota quando o credito acaba ou o risco e critico', () => {
  const semCredito = chooseRoute('Triar logs de erro', { risk: 'baixo', deepseekBudgetLeftUsd: 0 });
  assert.equal(semCredito.deepseek.allowed, false);
  assert.equal(semCredito.fallbacks.includes('deepseek'), false);
  assert.ok(semCredito.notes.some((note) => note.includes('credito')));

  const comCredito = chooseRoute('Triar logs de erro', { risk: 'baixo', deepseekBudgetLeftUsd: 2.5 });
  assert.equal(comCredito.deepseek.allowed, true);
  assert.equal(comCredito.deepseek.limitUsd, 5);
  assert.ok(comCredito.fallbacks.includes('deepseek'));

  const critico = chooseRoute('Ajustar migracao de dados', { risk: 'critico' });
  assert.equal(critico.deepseek.allowed, false);
  assert.equal(critico.fallbacks.includes('deepseek'), false);
});

test('a cadeia de fallback sempre termina em um agente local', () => {
  for (const task of ['Triar logs', 'Renomear campos', 'Bug com falhas repetidas de teste; repair', 'Planejar arquitetura ampla para monorepo']) {
    const route = chooseRoute(task, { risk: 'baixo' });
    assert.ok(route.fallbacks.length > 0, task);
    assert.ok(route.fallbacks.some((agent) => ['gpt', 'coder', 'next', 'qwen'].includes(agent)), task);
    assert.equal(route.fallbacks.includes('claude-juiz'), false, task);
  }
});

test('claude-juiz nunca implementa e claude-lane nunca julga', () => {
  const critico = chooseRoute('Revisar seguranca do login', { risk: 'critico' });
  assert.equal(critico.target === 'claude-juiz', false);
  assert.equal(critico.fallbacks.includes('claude-juiz'), false);

  const laneUx = chooseRoute('Revisar UX da listagem', { risk: 'baixo', capacityMode: 'red' });
  assert.equal(laneUx.target, 'claude-lane');
  assert.equal(laneUx.secondReview.includes('claude-lane'), false);
});

test('troca de dono na rodada exige handoff', () => {
  const semTroca = chooseRoute('Triar logs', { risk: 'baixo', currentOwner: 'codex' });
  assert.equal(semTroca.handoffRequired, false);

  const comTroca = chooseRoute('Triar logs', { risk: 'baixo', capacityMode: 'red', currentOwner: 'codex' });
  assert.equal(comTroca.handoffRequired, true);
  assert.ok(comTroca.notes.some((note) => note.includes('handoff obrigatorio')));

  const semDono = chooseRoute('Triar logs', { risk: 'baixo' });
  assert.ok(semDono.notes.some((note) => note.includes('OWNER.md')));
});

test('parseOwner aceita exatamente um dono valido', () => {
  const valido = parseOwner(renderOwner({ owner: 'codex', mode: 'qualidade', worktree: '../wt/codex', timestamp: '2026-08-04T00:00:00.000Z', reason: 'rodada inicial' }));
  assert.equal(valido.valid, true);
  assert.equal(valido.owner, 'codex');
  assert.deepEqual(valido.problems, []);

  const doisDonos = parseOwner('- owner: codex\n- owner: glm-omo\n- mode: qualidade\n- worktree: x\n- timestamp: y\n- reason: z\n');
  assert.equal(doisDonos.valid, false);
  assert.ok(doisDonos.problems.some((problem) => problem.includes('exatamente um campo owner')));

  const naoDefinido = parseOwner('- owner: nao definido\n- mode: nao definido\n- worktree: nao definido\n- timestamp: nao definido\n- reason: nao definido\n');
  assert.equal(naoDefinido.valid, false);
  assert.ok(naoDefinido.problems.some((problem) => problem.includes('owner invalido')));
});

test('handoff registra dono anterior, novo dono e motivo', () => {
  const handoff = renderHandoff({ from: 'codex', to: 'glm-omo', mode: 'preservacao', worktree: '../wt/glm', reason: 'cota vermelha', timestamp: '2026-08-04T00:00:00.000Z' });
  assert.match(handoff, /Dono anterior: codex/);
  assert.match(handoff, /Novo dono: glm-omo/);
  assert.match(handoff, /Motivo: cota vermelha/);
});

test('parseArgs separa flags com valor de flags booleanas', () => {
  const { positionals, flags } = parseArgs(['route', 'corrigir', 'bug', '--risk', 'alto', '--local-only']);
  assert.deepEqual(positionals, ['route', 'corrigir', 'bug']);
  assert.equal(flags['--risk'], 'alto');
  assert.equal(flags['--local-only'], true);
  assert.throws(() => parseArgs(['route', '--risk']), /Faltou o valor/);
});

test('OWNER.md versionado passa no parser de estrutura', async () => {
  const owner = parseOwner(await readFile(resolve(root, 'context/OWNER.md'), 'utf8'));
  assert.equal(owner.problems.some((problem) => problem.includes('exatamente um campo owner')), false);
});

test('config separa claude-lane de claude-juiz', async () => {
  const config = JSON.parse(await readFile(resolve(root, 'config/agents.json'), 'utf8'));
  assert.equal(config.cloudAgents['claude-lane'].canEdit, true);
  assert.equal(config.cloudAgents['claude-lane'].canJudge, false);
  assert.equal(config.cloudAgents['claude-juiz'].canEdit, false);
  assert.equal(config.cloudAgents['claude-juiz'].canJudge, true);
  assert.equal(config.commands.claudeLane !== undefined, true);
  assert.equal(config.commands.claudeJudge !== undefined, true);
  assert.notEqual(config.commands.overrides.claudeLane, config.commands.overrides.claudeJudge);
});
