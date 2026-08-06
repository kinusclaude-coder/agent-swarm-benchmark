import test from 'node:test';
import assert from 'node:assert/strict';
import { formatStatusLine, parseStatus, renderStatus } from '../scripts/status.mjs';

const LONGO = 'x'.repeat(400);

test('escrita recusa campo acima do limite', () => {
  assert.throws(
    () => formatStatusLine({ lane: 'claude', modelo: 'opus', tarefa: LONGO, eta: '5min', estado: 'teste' }),
    /passa de 200 caracteres/,
  );
});

test('leitura de STATUS.md com linha longa nao derruba a ferramenta', () => {
  // Regressao real: uma linha gravada acima do limite -- por versao anterior do
  // script ou edicao manual -- fazia `renderStatus` lancar. Efeito observado no
  // StockFlow em 2026-08-05: `status.mjs show` E `status.mjs set` falhavam os
  // dois, com mensagem que parecia ser sobre o texto novo, e o STATUS ficou
  // quatro rodadas sem atualizacao.
  const arquivo = [
    '## Estado atual',
    '',
    `TIME: glm | MODELO: glm-5.2 | TAREFA: ${LONGO} | ETA: destravar | ESTADO: bloqueado`,
    '',
    '## Historico',
    '',
    '- sem atualizacao registrada',
  ].join('\n');

  const { entries, historico } = parseStatus(arquivo);
  assert.equal(entries.length, 1);

  const saida = renderStatus({ entries, historico, timestamp: '2026-08-05T00:00:00.000Z' });
  assert.match(saida, /TIME: glm/);
  assert.match(saida, /ESTADO: bloqueado/);
  assert.match(saida, /…/, 'o campo longo deve ser truncado, nao rejeitado');
});

test('campo dentro do limite atravessa a renderizacao intacto', () => {
  const tarefa = 'Fase 5 r2: dominio transacional, 139 verdes';
  const entries = [{ lane: 'claude', modelo: 'opus-5', tarefa, eta: 'juiz', estado: 'teste' }];
  const saida = renderStatus({ entries, historico: [], timestamp: '2026-08-05T00:00:00.000Z' });
  assert.match(saida, new RegExp(`TAREFA: ${tarefa.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.doesNotMatch(saida, /…/);
});
