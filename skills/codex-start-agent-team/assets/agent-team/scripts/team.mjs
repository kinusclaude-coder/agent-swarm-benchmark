#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

const root = resolve(import.meta.dirname, '..');
const config = JSON.parse(await readFile(resolve(root, 'config/agents.json'), 'utf8'));

export const OWNERS = ['codex', 'glm-omo', 'gpt-oss-local', 'claude'];
export const OWNER_MODES = ['qualidade', 'preservacao', 'contingencia'];
export const CAPACITY_MODES = ['green', 'yellow', 'red'];

const RISK_ALIASES = {
  baixo: 'low', low: 'low',
  medio: 'medium', médio: 'medium', medium: 'medium',
  alto: 'high', high: 'high',
  critico: 'critical', crítico: 'critical', critical: 'critical',
};

// claude-juiz nunca implementa; claude-lane nunca julga o proprio diff.
const CLOUD_AGENTS = new Set(['glm', 'claude-lane', 'deepseek']);
const FALLBACK_CHAIN = {
  qwen: ['coder', 'gpt'],
  coder: ['gpt', 'next'],
  next: ['gpt'],
  gpt: ['glm', 'claude-lane'],
  glm: ['claude-lane', 'gpt'],
  'claude-lane': ['glm', 'gpt'],
  codex: ['claude-lane', 'gpt'],
};

export function normalizeRisk(risk) {
  if (risk === undefined || risk === null || String(risk).trim() === '') {
    throw new Error('risk e obrigatorio: baixo, medio, alto ou critico.');
  }
  const normalized = RISK_ALIASES[String(risk).trim().toLowerCase()];
  if (!normalized) throw new Error(`Risco invalido: ${risk}. Use baixo, medio, alto ou critico.`);
  return normalized;
}

export function chooseRoute(task, options = {}) {
  if (typeof task !== 'string' || !task.trim()) throw new Error('Informe a descricao da tarefa.');

  const risk = normalizeRisk(options.risk);
  const cloudAllowed = options.cloudAllowed ?? true;
  if (typeof cloudAllowed !== 'boolean') throw new Error('cloudAllowed deve ser booleano.');
  const capacityMode = options.capacityMode ?? 'green';
  if (!CAPACITY_MODES.includes(capacityMode)) throw new Error('capacityMode deve ser green, yellow ou red.');
  const deepseekBudgetLeftUsd = options.deepseekBudgetLeftUsd ?? config.cloudAgents.deepseek.initialBudgetUsd;
  if (!Number.isFinite(deepseekBudgetLeftUsd) || deepseekBudgetLeftUsd < 0) throw new Error('deepseekBudgetLeftUsd deve ser >= 0.');
  const currentOwner = options.currentOwner ?? null;
  if (currentOwner !== null && !OWNERS.includes(currentOwner)) throw new Error(`Dono atual invalido: ${currentOwner}. Use ${OWNERS.join(', ')}.`);

  const text = task.toLowerCase();
  const has = (words) => words.some((word) => text.includes(word));
  const inferredCritical = has(['pagamento', 'payment', 'auth', 'autentica', 'seguran', 'transa', 'migra', 'produção', 'producao', 'dados', 'concorr', 'race condition']);
  const wideContext = has(['monorepo', 'múltiplos serviços', 'multiplos servicos', 'cross-service', 'cross service', 'base inteira', 'arquitetura ampla']);
  const repair = has(['segunda falha', 'falhou duas', 'falhas repetidas', 'repair']) && has(['teste', 'test', 'bug', 'regress']);
  const ux = /\b(?:ux|ui)\b/.test(text) || has(['visual', 'acessibilidade', 'screenshot', 'design']);
  const mechanical = has(['boilerplate', 'renomear', 'rename', 'formatar', 'lint', 'fixture', 'refactor mecânico', 'refactor mecanico']);

  const notes = [];
  const critical = risk === 'critical' || inferredCritical;
  if (inferredCritical && risk !== 'critical') notes.push(`risco declarado "${risk}" elevado para critico pelo dominio da tarefa`);
  const effectiveRisk = critical ? 'critical' : risk;

  const owner = capacityMode === 'red' ? (cloudAllowed ? 'glm-omo' : 'gpt-oss-local') : 'codex';
  const ownerMode = owner === 'codex' ? 'qualidade' : owner === 'glm-omo' ? 'preservacao' : 'contingencia';
  if (capacityMode === 'yellow') notes.push('faixa amarela: Codex segue dono, sem abrir novos subagentes Codex');

  let target = 'qwen';
  let reason = 'triagem ou tarefa local de baixo risco';
  if (critical) {
    target = 'gpt';
    reason = 'mudanca critica exige lider tecnico local e segunda revisao independente';
  } else if (ux) {
    if (owner === 'codex') {
      target = 'codex';
      reason = 'Codex conduz UX/UI e verificacao visual';
    } else {
      target = cloudAllowed ? 'claude-lane' : 'gpt';
      reason = 'Codex esta fora do caminho operacional; a lane assume UX/UI com revisao visual';
    }
  } else if (wideContext) {
    target = cloudAllowed ? 'glm' : 'gpt';
    reason = cloudAllowed ? 'a tarefa pede contexto amplo; GLM e a escalada em nuvem' : 'cloud proibida; GPT-OSS conduz contexto amplo localmente';
  } else if (repair) {
    target = 'next';
    reason = 'reparo alternativo apos falhas repetidas';
  } else if (mechanical) {
    target = 'coder';
    reason = 'tarefa mecanica pode usar o executor economico';
  }

  const deepseekAllowed = cloudAllowed && !critical && deepseekBudgetLeftUsd > 0;
  const deepseek = {
    allowed: deepseekAllowed,
    budgetLeftUsd: deepseekBudgetLeftUsd,
    limitUsd: config.cloudAgents.deepseek.initialBudgetUsd,
    reason: !cloudAllowed
      ? 'cloud proibida nesta tarefa'
      : critical
        ? 'risco critico: DeepSeek nao atua sozinho antes de vencer o harness'
        : deepseekBudgetLeftUsd > 0
          ? 'Explorer, testes e Fixer de escopo pequeno; registre cada chamada em context/spend.md'
          : 'credito esgotado: lane parada ate nova autorizacao',
  };
  if (cloudAllowed && !critical && deepseekBudgetLeftUsd <= 0) notes.push('DeepSeek fora da rota: credito de US$5 esgotado');

  const fallbacks = [...new Set([
    ...FALLBACK_CHAIN[target].filter((agent) => cloudAllowed || !CLOUD_AGENTS.has(agent)),
    ...(deepseekAllowed ? ['deepseek'] : []),
  ])].filter((agent) => agent !== target);

  const requiresSecondReview = critical || effectiveRisk === 'high';
  let secondReview = [];
  if (requiresSecondReview) {
    const candidates = [
      ...(critical && cloudAllowed ? ['claude-juiz'] : []),
      'gpt',
      ...(critical && !cloudAllowed ? ['qwen'] : []),
    ];
    secondReview = [...new Set(candidates)].filter((agent) => agent !== target);
    if (!secondReview.length) secondReview = cloudAllowed ? ['claude-juiz'] : ['qwen'];
    if (critical && !cloudAllowed) notes.push('sem cloud: segunda leitura local + blast radius CRG substituem o juiz, com risco registrado no ledger');
  }

  const handoffRequired = currentOwner !== null && currentOwner !== owner;
  if (handoffRequired) notes.push(`handoff obrigatorio: ${currentOwner} -> ${owner}, registre no ledger antes de editar`);
  if (currentOwner === null) notes.push('defina o dono da rodada em context/OWNER.md antes de qualquer edicao');

  return {
    owner,
    ownerMode,
    capacityMode,
    codexSubagents: owner === 'codex' && capacityMode === 'green',
    handoffRequired,
    target,
    reason,
    risk: effectiveRisk,
    declaredRisk: risk,
    cloudAllowed,
    requireTests: true,
    visualReview: ux,
    fallbacks,
    deepseek,
    requiresSecondReview,
    secondReview,
    notes,
  };
}

export function parseOwner(text) {
  const read = (name) => {
    const matches = [...text.matchAll(new RegExp(`^-\\s*${name}:\\s*(.*)$`, 'gmi'))];
    return { count: matches.length, value: matches[0]?.[1].trim() ?? '' };
  };
  const fields = {};
  const problems = [];
  const ownerField = read('owner');
  if (ownerField.count !== 1) problems.push(`context/OWNER.md deve ter exatamente um campo owner (encontrados ${ownerField.count}).`);
  fields.owner = ownerField.value;
  if (!OWNERS.includes(fields.owner)) problems.push(`owner invalido: "${fields.owner || 'vazio'}". Use ${OWNERS.join(', ')}.`);

  const modeField = read('mode');
  fields.mode = modeField.value;
  if (!OWNER_MODES.includes(fields.mode)) problems.push(`mode invalido: "${fields.mode || 'vazio'}". Use ${OWNER_MODES.join(' | ')}.`);

  for (const name of ['worktree', 'timestamp', 'reason']) {
    const field = read(name);
    fields[name] = field.value;
    if (!field.value || field.value.toLowerCase() === 'nao definido') problems.push(`${name} nao definido em context/OWNER.md.`);
  }

  return { ...fields, valid: problems.length === 0, problems };
}

export function renderOwner({ owner, mode, worktree, timestamp, reason }) {
  return `# Dono operacional da rodada

Preencha antes de qualquer agente editar. Existe exatamente um dono por rodada e somente ele integra a entrega. Troca de dono exige handoff registrado em \`ledger.md\`.

- owner: ${owner}
- mode: ${mode}
- worktree: ${worktree}
- timestamp: ${timestamp}
- reason: ${reason}

Valores aceitos: owner \`${OWNERS.join('` | `')}\`; mode \`${OWNER_MODES.join('` | `')}\`.

## Troca de dono

1. Pare novas edicoes na worktree anterior.
2. Registre objetivo, aceite, estado dos testes, diff e decisoes pendentes no ledger.
3. Atualize os campos acima antes de iniciar a nova lane.

\`node scripts/team.mjs owner set <dono> --mode <modo> --worktree <caminho> --reason "<motivo>"\` faz os passos 2 e 3 juntos.
`;
}

export function renderHandoff({ from, to, mode, worktree, reason, timestamp }) {
  return `### ${timestamp} — handoff de dono

- Dono anterior: ${from ?? 'nao definido'}
- Novo dono: ${to}
- Modo: ${mode}
- Worktree: ${worktree}
- Motivo: ${reason}
- Estado dos testes e do diff: registrar antes de retomar edicoes
- Decisoes pendentes: registrar antes de retomar edicoes
`;
}

function usage() {
  console.log(`Uso:
  node scripts/team.mjs status
  node scripts/team.mjs route "descricao da tarefa" --risk <baixo|medio|alto|critico> [--local-only] [--capacity <green|yellow|red>] [--deepseek-budget <usd>] [--owner <codex|glm-omo|gpt-oss-local|claude>]
  node scripts/team.mjs owner
  node scripts/team.mjs owner set <codex|glm-omo|gpt-oss-local|claude> --mode <qualidade|preservacao|contingencia> --worktree <caminho> --reason "<motivo>"
  node scripts/team.mjs load <gpt|qwen|coder|next> [--context 16384]
  node scripts/team.mjs unload <gpt|qwen|coder|next>
  node scripts/team.mjs chat <gpt|qwen|coder|next> <arquivo-do-prompt>
  node scripts/team.mjs packet <arquivo-da-tarefa> [arquivos-de-contexto...]
  node scripts/team.mjs doctor

Status das lanes (protocolo de andamento):
  node scripts/team.mjs status-line --lane <lane> --modelo <nome> --tarefa <resumo> --eta <estimativa> --estado <em andamento|teste|bloqueado|concluido>
  node scripts/team.mjs update-status --lane ... (mesmos campos; grava context/STATUS.md)
  node scripts/status.mjs show

A UI nativa do Codex/Claude nao e modificavel por skill: publique a linha do protocolo na
mensagem de andamento e mantenha context/STATUS.md atualizado.

--risk e obrigatorio em route: a politica nao tem risco padrao.`);
}

export function parseArgs(argv) {
  const valueFlags = new Set([
    '--risk', '--capacity', '--deepseek-budget', '--owner', '--context', '--mode', '--worktree', '--reason',
    // protocolo de status das lanes (scripts/status.mjs)
    '--lane', '--modelo', '--tarefa', '--eta', '--estado',
  ]);
  const positionals = [];
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (valueFlags.has(item)) {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`Faltou o valor de ${item}.`);
      flags[item] = value;
      index += 1;
    } else if (item.startsWith('--')) {
      flags[item] = true;
    } else {
      positionals.push(item);
    }
  }
  return { positionals, flags };
}

async function api(path, options = {}) {
  const response = await fetch(`${config.lmStudioBaseUrl}${path}`, {
    headers: { 'content-type': 'application/json', ...options.headers },
    ...options,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${text}`);
  return text ? JSON.parse(text) : {};
}

function localAgent(name) {
  const agent = config.localAgents[name];
  if (!agent) throw new Error(`Agente local desconhecido: ${name}`);
  return agent;
}

async function status() {
  const models = await api('/api/v1/models');
  const rows = Object.entries(config.localAgents).map(([name, agent]) => {
    const found = models.models.find((model) => model.key === agent.model);
    const instance = found?.loaded_instances?.[0];
    return {
      agent: name,
      model: agent.model,
      loaded: Boolean(instance),
      context: instance?.config?.context_length ?? '-',
    };
  });
  console.table(rows);
}

async function load(name, flags) {
  const agent = localAgent(name);
  const requested = Number(flags['--context'] ?? agent.contextLength);
  if (!Number.isSafeInteger(requested) || requested < 1024) throw new Error('Contexto deve ser um inteiro >= 1024.');
  const models = await api('/api/v1/models');
  const loaded = models.models.flatMap((model) => model.loaded_instances ?? []).map((instance) => instance.id);
  for (const instanceId of loaded) {
    if (instanceId !== agent.model) await api('/api/v1/models/unload', { method: 'POST', body: JSON.stringify({ instance_id: instanceId }) });
  }
  const current = models.models.find((model) => model.key === agent.model)?.loaded_instances?.[0];
  if (!current) await api('/api/v1/models/load', { method: 'POST', body: JSON.stringify({ model: agent.model, context_length: requested }) });
  console.log(`${name} pronto: ${agent.model} (contexto ${requested}).`);
}

async function unload(name) {
  const agent = localAgent(name);
  await api('/api/v1/models/unload', { method: 'POST', body: JSON.stringify({ instance_id: agent.model }) });
  console.log(`${name} descarregado.`);
}

async function chat(name, promptFile) {
  const agent = localAgent(name);
  const prompt = await readFile(resolve(process.cwd(), promptFile), 'utf8');
  const body = {
    model: agent.model,
    system_prompt: `Voce e ${agent.role}. Siga o contrato fornecido, nao invente APIs e seja explicito sobre incertezas.`,
    input: prompt,
    temperature: 0,
  };
  if (agent.reasoning) body.reasoning = agent.reasoning;
  const result = await api('/api/v1/chat', { method: 'POST', body: JSON.stringify(body) });
  const message = result.output?.filter((item) => item.type === 'message').map((item) => item.content).join('\n') ?? '';
  process.stdout.write(`${message}\n`);
  console.error(JSON.stringify(result.stats ?? {}, null, 2));
}

async function packet(taskFile, contextFiles) {
  const [task, ledger] = await Promise.all([
    readFile(resolve(process.cwd(), taskFile), 'utf8'),
    readFile(resolve(root, 'context/ledger.md'), 'utf8'),
  ]);
  const snippets = await Promise.all(contextFiles.map(async (file) => {
    const content = await readFile(resolve(process.cwd(), file), 'utf8');
    return `\n## Arquivo: ${file}\n${content.slice(0, 12_000)}`;
  }));
  console.log(`# Pacote de tarefa\n\n## Tarefa\n${task}\n\n## Memoria do projeto\n${ledger}\n${snippets.join('\n')}`);
}

async function readOwner() {
  return parseOwner(await readFile(resolve(root, 'context/OWNER.md'), 'utf8'));
}

async function showOwner() {
  const owner = await readOwner();
  console.log(JSON.stringify(owner, null, 2));
  if (!owner.valid) process.exitCode = 1;
}

async function setOwner(next, flags) {
  if (!OWNERS.includes(next)) throw new Error(`Dono invalido: ${next ?? 'vazio'}. Use ${OWNERS.join(', ')}.`);
  const mode = flags['--mode'];
  const worktree = flags['--worktree'];
  const reason = flags['--reason'];
  if (!OWNER_MODES.includes(mode)) throw new Error(`--mode e obrigatorio: ${OWNER_MODES.join(' | ')}.`);
  if (!worktree) throw new Error('--worktree e obrigatorio.');
  if (!reason) throw new Error('--reason e obrigatorio.');

  const previous = await readOwner();
  const timestamp = new Date().toISOString();
  const ownerPath = resolve(root, 'context/OWNER.md');
  const ledgerPath = resolve(root, 'context/ledger.md');
  const ledger = await readFile(ledgerPath, 'utf8');
  const handoff = renderHandoff({ from: OWNERS.includes(previous.owner) ? previous.owner : null, to: next, mode, worktree, reason, timestamp });

  await writeFile(ledgerPath, `${ledger.trimEnd()}\n\n${handoff}`);
  await writeFile(ownerPath, renderOwner({ owner: next, mode, worktree, timestamp, reason }));
  console.log(`Dono da rodada: ${next} (${mode}). Handoff registrado em context/ledger.md.`);
}

function doctor() {
  console.log(JSON.stringify({
    lmStudio: config.lmStudioBaseUrl,
    glmConfigured: Boolean(process.env.ZAI_API_KEY),
    deepseekConfigured: Boolean(process.env.DEEPSEEK_API_KEY),
    deepseekBudgetUsd: config.cloudAgents.deepseek.initialBudgetUsd,
    glmSwarmCommand: process.env.AGENT_TEAM_GLM_SWARM_COMMAND ?? config.commands.glmSwarm,
    claudeLaneCommand: process.env.AGENT_TEAM_CLAUDE_LANE_COMMAND ?? config.commands.claudeLane,
    claudeJudgeCommand: process.env.AGENT_TEAM_CLAUDE_JUDGE_COMMAND ?? config.commands.claudeJudge,
    claudeModes: [
      'claude-lane: implementa em worktree proprio; nunca julga o proprio diff',
      'claude-juiz: revisa diff/testes/alternativas; nunca edita nem integra',
    ],
    statusProtocol: 'TIME: <lane> | MODELO: <nome> | TAREFA: <resumo> | ETA: <estimativa> | ESTADO: <em andamento|teste|bloqueado|concluido>',
    statusFile: 'context/STATUS.md (node scripts/team.mjs status-line|update-status)',
    statusUiLimit: 'skill nao altera o rodape nativo da UI do Codex/Claude; o canal oficial e a mensagem de andamento + context/STATUS.md',
    rules: [
      'route exige --risk explicito',
      'um unico dono por rodada em context/OWNER.md; troca exige handoff no ledger',
      'risco critico exige segunda revisao independente do autor',
      'todo codigo de agente exige testes antes de merge',
      'cada lane publica a linha de status a cada troca de estado e registra em context/STATUS.md',
    ],
  }, null, 2));
}

async function main(argv) {
  const { positionals, flags } = parseArgs(argv);
  const [command, ...rest] = positionals;
  if (!command || command === 'help' || flags['--help']) return usage();
  if (command === 'status') return status();
  if (command === 'route') {
    const task = rest.join(' ');
    if (!task) throw new Error('Informe a descricao da tarefa.');
    if (!flags['--risk']) throw new Error('Informe --risk <baixo|medio|alto|critico>. A politica nao tem risco padrao.');
    return console.log(JSON.stringify(chooseRoute(task, {
      risk: flags['--risk'],
      cloudAllowed: !flags['--local-only'],
      capacityMode: flags['--capacity'] ?? 'green',
      deepseekBudgetLeftUsd: Number(flags['--deepseek-budget'] ?? config.cloudAgents.deepseek.initialBudgetUsd),
      currentOwner: flags['--owner'] ?? null,
    }), null, 2));
  }
  if (command === 'owner') return rest[0] === 'set' ? setOwner(rest[1], flags) : showOwner();
  if (command === 'load') return load(rest[0], flags);
  if (command === 'unload') return unload(rest[0]);
  if (command === 'chat') return chat(rest[0], rest[1]);
  if (command === 'packet') return packet(rest[0], rest.slice(1));
  if (command === 'status-line') {
    const { printStatusLine } = await import('./status.mjs');
    return printStatusLine(flags);
  }
  if (command === 'update-status') {
    const { setStatus } = await import('./status.mjs');
    return setStatus(flags);
  }
  if (command === 'doctor') return doctor();
  throw new Error(`Comando desconhecido: ${command}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Erro: ${error.message}`);
    process.exitCode = 1;
  });
}
