// Testes do bootstrap-crg.sh e do dedup dos hooks do Codex.
//
// Os dois casos cobertos aqui sao defeitos que existiram de verdade e passaram
// por uma rodada de teste manual sem serem notados. Ambos falham em SILENCIO --
// nada quebra, apenas se perde configuracao ou protecao. Por isso viraram teste.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { dedupHooks } from '../scripts/dedup-codex-hooks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BOOTSTRAP = join(HERE, '..', 'scripts', 'bootstrap-crg.sh');

const cmd = (command) => ({ type: 'command', command });

// --- dedup -------------------------------------------------------------------

test('dedup remove a copia que o instalador acrescenta', () => {
  const config = {
    hooks: {
      PostToolUse: [
        {
          matcher: 'Write|Edit|Bash',
          hooks: [cmd('uvx code-review-graph update'), cmd('uvx code-review-graph update')],
        },
      ],
    },
  };

  const { config: out, removed } = dedupHooks(config);

  assert.equal(removed, 1);
  assert.equal(out.hooks.PostToolUse[0].hooks.length, 1);
});

test('dedup NAO remove o mesmo comando sob gatilho diferente', () => {
  // O instalador cobre Write|Edit|Bash. Se o usuario acrescentou o mesmo comando
  // para NotebookEdit, essa e uma escolha dele -- deduplicar por comando apenas,
  // ignorando o matcher, apagaria a cobertura em silencio.
  const config = {
    hooks: {
      PostToolUse: [
        { matcher: 'Write|Edit|Bash', hooks: [cmd('uvx code-review-graph update')] },
        { matcher: 'NotebookEdit', hooks: [cmd('uvx code-review-graph update')] },
      ],
    },
  };

  const { config: out, removed } = dedupHooks(config);

  assert.equal(removed, 0);
  assert.deepEqual(
    out.hooks.PostToolUse.map((e) => e.matcher),
    ['Write|Edit|Bash', 'NotebookEdit'],
  );
});

test('dedup descarta a entrada que ficou sem nenhum hook', () => {
  const config = {
    hooks: {
      SessionStart: [
        { matcher: 'startup', hooks: [cmd('uvx code-review-graph status')] },
        { matcher: 'startup', hooks: [cmd('uvx code-review-graph status')] },
      ],
    },
  };

  const { config: out, removed } = dedupHooks(config);

  assert.equal(removed, 1);
  assert.equal(out.hooks.SessionStart.length, 1);
});

test('dedup preserva hooks de terceiros e nao muta a entrada', () => {
  const config = {
    hooks: {
      SessionStart: [{ matcher: 'startup', hooks: [cmd('echo adhd'), cmd('uvx code-review-graph status')] }],
    },
  };
  const antes = JSON.parse(JSON.stringify(config));

  const { config: out, removed } = dedupHooks(config);

  assert.equal(removed, 0);
  assert.equal(out.hooks.SessionStart[0].hooks.length, 2);
  assert.deepEqual(config, antes, 'dedupHooks nao deve mutar a entrada');
});

test('dedup ignora formatos que nao reconhece', () => {
  for (const entrada of [null, {}, { hooks: null }, { hooks: [] }, { hooks: { X: 'nao-array' } }]) {
    assert.doesNotThrow(() => dedupHooks(entrada));
    assert.equal(dedupHooks(entrada).removed, 0);
  }
});

// --- deteccao de hooks de terceiro -------------------------------------------

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

/** Chama uma funcao do bootstrap sem executar o script. */
function callBootstrap(fn, arg) {
  return execFileSync('bash', ['-c', `source "${BOOTSTRAP}"; ${fn} "${arg}"`], {
    encoding: 'utf8',
  }).trim();
}

function repoComHook(hookName, conteudo) {
  const dir = mkdtempSync(join(tmpdir(), 'crg-test-'));
  const main = join(dir, 'principal');
  mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'config', 'user.email', 'test@local');
  git(main, 'config', 'user.name', 'Teste');
  writeFileSync(join(main, 'a.txt'), 'x\n');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'init');

  const hooks = join(main, '.git', 'hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, hookName), conteudo);
  chmodSync(join(hooks, hookName), 0o755);

  return { dir, main };
}

test('deteccao acha hook de terceiro em repositorio comum', () => {
  const { dir, main } = repoComHook('pre-push', '#!/bin/sh\necho lint\n');
  try {
    assert.equal(callBootstrap('foreign_hooks', main), 'pre-push');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deteccao acha hook de terceiro DE DENTRO de um worktree', () => {
  // Em worktree, `.git` e um arquivo apontando para o gitdir, entao
  // `$root/.git/hooks` nao existe. Supor esse caminho fazia a deteccao concluir
  // que nao havia hook nenhum -- e o core.hooksPath desligava os hooks reais sem
  // avisar. O kit roda as lanes em worktree, entao este e o caso normal, nao o
  // excepcional.
  const { dir, main } = repoComHook('pre-push', '#!/bin/sh\necho lint\n');
  const lane = join(dir, 'lane');
  try {
    git(main, 'worktree', 'add', '-q', lane, '-b', 'lane');

    assert.notEqual(
      git(lane, 'rev-parse', '--show-toplevel'),
      main,
      'o worktree deve ter toplevel proprio',
    );
    assert.equal(callBootstrap('foreign_hooks', lane), 'pre-push');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deteccao ignora .sample e o hook do proprio CRG', () => {
  const { dir, main } = repoComHook('pre-commit.sample', '#!/bin/sh\nexit 0\n');
  try {
    const hooks = join(main, '.git', 'hooks');
    writeFileSync(join(hooks, 'pre-commit'), '#!/bin/sh\ncode-review-graph detect-changes\n');
    chmodSync(join(hooks, 'pre-commit'), 0o755);

    assert.equal(callBootstrap('foreign_hooks', main), '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hooks_dir NAO segue o core.hooksPath', () => {
  // `git rev-parse --git-path hooks` respeita o core.hooksPath. Usando essa
  // forma, depois de ativarmos `.githooks` a funcao passava a apontar para la --
  // e quem fosse aposentar o pre-commit morto do CRG movia o NOSSO escudo, que e
  // justamente o que impede o instalador de gravar a versao quebrada em
  // diretorio versionado. Aqui exigimos o diretorio nativo, sempre.
  const { dir, main } = repoComHook('pre-push', '#!/bin/sh\nexit 0\n');
  try {
    git(main, 'config', 'core.hooksPath', '.githooks');

    const resolvido = callBootstrap('hooks_dir', main);

    assert.ok(
      !resolvido.includes('.githooks'),
      `hooks_dir seguiu o core.hooksPath: "${resolvido}"`,
    );
    assert.ok(resolvido.endsWith('/.git/hooks'), `esperava o diretorio nativo, veio "${resolvido}"`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hooks_dir resolve para caminho absoluto nos dois casos', () => {
  const { dir, main } = repoComHook('pre-push', '#!/bin/sh\nexit 0\n');
  const lane = join(dir, 'lane');
  try {
    git(main, 'worktree', 'add', '-q', lane, '-b', 'lane');

    for (const alvo of [main, lane]) {
      const resolvido = callBootstrap('hooks_dir', alvo);
      assert.ok(resolvido.startsWith('/'), `esperava caminho absoluto, veio "${resolvido}"`);
      assert.ok(resolvido.endsWith('/hooks'), `esperava terminar em /hooks, veio "${resolvido}"`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
