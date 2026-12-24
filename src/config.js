import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = 'prove-it.config.json';
export const AGENTS = ['claude', 'codex', 'command'];
export const ARM_TYPES = ['baseline', 'claude-md', 'skill', 'files'];

export const DEFAULTS = {
  agent: 'claude',
  model: null,
  runsPerArm: 3,
  parallel: 1,
  timeoutSec: 900,
  verifyTimeoutSec: 300,
  setup: null,
  linkNodeModules: true,
  compareTo: null,
  agentCommand: null,
  extraArgs: [],
};

/** Load and validate a config file. Returns a normalized config object. */
export function loadConfig(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    throw new Error(`Config not found: ${abs}\nRun "prove-it init" to create one.`);
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (e) {
    throw new Error(`Config ${abs} is not valid JSON: ${e.message}`);
  }
  return normalizeConfig(raw, path.dirname(abs));
}

export function normalizeConfig(raw, baseDir) {
  const cfg = { ...DEFAULTS, ...raw };
  const errors = [];
  if (!AGENTS.includes(cfg.agent)) errors.push(`"agent" must be one of ${AGENTS.join(', ')} (got "${cfg.agent}")`);
  if (cfg.agent === 'command' && !cfg.agentCommand) errors.push('"agentCommand" is required when agent is "command"');
  if (!Number.isInteger(cfg.runsPerArm) || cfg.runsPerArm < 1) errors.push('"runsPerArm" must be an integer >= 1');
  if (!Number.isInteger(cfg.parallel) || cfg.parallel < 1) errors.push('"parallel" must be an integer >= 1');
  if (!Array.isArray(cfg.arms) || cfg.arms.length < 2) errors.push('"arms" must be an array with at least 2 arms (e.g. baseline + skill)');
  if (!Array.isArray(cfg.tasks) || cfg.tasks.length < 1) errors.push('"tasks" must be a non-empty array');

  cfg.repo = path.resolve(baseDir, cfg.repo || '.');
  cfg.configDir = baseDir;

  const armNames = new Set();
  (cfg.arms || []).forEach((arm, i) => {
    if (!arm || typeof arm !== 'object') return errors.push(`arms[${i}] must be an object`);
    if (!arm.name) errors.push(`arms[${i}].name is required`);
    if (armNames.has(arm.name)) errors.push(`duplicate arm name "${arm.name}"`);
    armNames.add(arm.name);
    if (!ARM_TYPES.includes(arm.type)) errors.push(`arms[${i}].type must be one of ${ARM_TYPES.join(', ')}`);
    if (arm.type === 'claude-md') {
      arm.path = arm.path ? path.resolve(baseDir, arm.path) : path.join(cfg.repo, 'CLAUDE.md');
    }
    if (arm.type === 'skill') {
      if (!arm.source) errors.push(`arms[${i}].source is required for skill arms (local folder or github "owner/repo[/sub/path]")`);
      if (arm.source && isLocalPath(arm.source)) arm.source = path.resolve(baseDir, arm.source);
      if (arm.withClaudeMd) {
        arm.claudeMdPath = typeof arm.withClaudeMd === 'string'
          ? path.resolve(baseDir, arm.withClaudeMd)
          : path.join(cfg.repo, 'CLAUDE.md');
      }
    }
    if (arm.type === 'files') {
      if (!arm.files || typeof arm.files !== 'object') errors.push(`arms[${i}].files must map workspace paths to local files`);
      else {
        for (const k of Object.keys(arm.files)) arm.files[k] = path.resolve(baseDir, arm.files[k]);
      }
    }
  });

  const taskIds = new Set();
  (cfg.tasks || []).forEach((t, i) => {
    if (!t || typeof t !== 'object') return errors.push(`tasks[${i}] must be an object`);
    if (!t.id) t.id = `task-${i + 1}`;
    if (taskIds.has(t.id)) errors.push(`duplicate task id "${t.id}"`);
    taskIds.add(t.id);
    if (!t.prompt || typeof t.prompt !== 'string') errors.push(`tasks[${i}].prompt is required`);
    if (!t.verify || typeof t.verify !== 'string') errors.push(`tasks[${i}].verify (a shell command, exit 0 = pass) is required`);
    if (t.hiddenTests && (!t.hiddenTests.ref || !Array.isArray(t.hiddenTests.paths))) {
      errors.push(`tasks[${i}].hiddenTests must be {"ref": "<git ref>", "paths": [..]}`);
    }
  });

  if (cfg.compareTo && !armNames.has(cfg.compareTo)) errors.push(`"compareTo" refers to unknown arm "${cfg.compareTo}"`);
  if (!cfg.compareTo && cfg.arms?.length) cfg.compareTo = cfg.arms[0].name;

  if (errors.length) {
    const err = new Error('Invalid prove-it config:\n  - ' + errors.join('\n  - '));
    err.validation = errors;
    throw err;
  }
  return cfg;
}

export function isLocalPath(s) {
  return s.startsWith('.') || s.startsWith('/') || s.startsWith('~') || /^[A-Za-z]:[\\/]/.test(s) || fs.existsSync(s);
}

export function exampleConfig({ verify = 'npm test', tasks } = {}) {
  return {
    $schema: 'https://raw.githubusercontent.com/kim40404/prove-it/main/schema.json',
    agent: 'claude',
    model: null,
    runsPerArm: 3,
    parallel: 1,
    timeoutSec: 900,
    setup: null,
    arms: [
      { name: 'baseline', type: 'baseline' },
      { name: 'my-claude-md', type: 'claude-md', path: 'CLAUDE.md' },
      { name: 'ponytail', type: 'skill', source: 'DietrichGebert/ponytail/skills/ponytail' },
    ],
    tasks: tasks || [
      {
        id: 'example-task',
        prompt: 'Describe a small, real change for this repo here (e.g. "Add input validation to parseDate() so invalid strings throw a RangeError").',
        verify,
      },
    ],
  };
}
