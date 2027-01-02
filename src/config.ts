import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = 'prove-it.config.json';
export const AGENTS = ['claude', 'codex', 'command'] as const;
export const ARM_TYPES = ['baseline', 'claude-md', 'skill', 'files'] as const;

export type AgentKind = (typeof AGENTS)[number];
export type ArmType = (typeof ARM_TYPES)[number];

export interface HiddenTestsSpec {
  ref: string;
  paths: string[];
}

export interface TaskSpec {
  id: string;
  prompt: string;
  verify: string;
  base?: string;
  hiddenTests?: HiddenTestsSpec;
  timeoutSec?: number;
  verifyTimeoutSec?: number;
}

export interface TaskInput extends Omit<TaskSpec, 'id'> {
  id?: string;
}

export interface ArmConfig {
  name: string;
  type: ArmType;
  path?: string;
  source?: string;
  withClaudeMd?: boolean | string;
  claudeMdPath?: string;
  files?: Record<string, string>;
}

export interface ProveItConfig {
  $schema?: string;
  repo: string;
  configDir: string;
  agent: AgentKind;
  agentCommand: string | null;
  model: string | null;
  runsPerArm: number;
  parallel: number;
  timeoutSec: number;
  verifyTimeoutSec: number;
  setup: string | null;
  linkNodeModules: boolean;
  isolateUserConfig?: boolean;
  dangerouslySkipPermissions?: boolean;
  compareTo: string;
  extraArgs: string[];
  strip?: string[];
  skillCache?: string;
  claudeBin?: string;
  codexBin?: string;
  arms: ArmConfig[];
  tasks: TaskSpec[];
}

export interface ProveItConfigInput {
  $schema?: string;
  repo?: string;
  configDir?: string;
  agent?: AgentKind;
  agentCommand?: string | null;
  model?: string | null;
  runsPerArm?: number;
  parallel?: number;
  timeoutSec?: number;
  verifyTimeoutSec?: number;
  setup?: string | null;
  linkNodeModules?: boolean;
  isolateUserConfig?: boolean;
  dangerouslySkipPermissions?: boolean;
  compareTo?: string | null;
  extraArgs?: string[];
  strip?: string[];
  skillCache?: string;
  claudeBin?: string;
  codexBin?: string;
  arms: ArmConfig[];
  tasks: TaskInput[];
}

export interface ExampleConfigOptions {
  verify?: string;
  tasks?: TaskSpec[];
}

export class ConfigValidationError extends Error {
  validation: string[];

  constructor(errors: string[]) {
    super('Invalid prove-it config:\n  - ' + errors.join('\n  - '));
    this.name = 'ConfigValidationError';
    this.validation = errors;
  }
}

export const DEFAULTS = {
  agent: 'claude' as AgentKind,
  model: null as string | null,
  runsPerArm: 3,
  parallel: 1,
  timeoutSec: 900,
  verifyTimeoutSec: 300,
  setup: null as string | null,
  linkNodeModules: true,
  dangerouslySkipPermissions: false,
  compareTo: null as string | null,
  agentCommand: null as string | null,
  extraArgs: [] as string[],
};

/** Load and validate a config file. Returns a normalized config object. */
export function loadConfig(file: string): ProveItConfig {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    throw new Error(`Config not found: ${abs}\nRun "prove-it init" to create one.`);
  }
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(fs.readFileSync(abs, 'utf8')) as Record<string, unknown>;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`Config ${abs} is not valid JSON: ${msg}`);
  }
  return normalizeConfig(raw, path.dirname(abs));
}

export function normalizeConfig(
  raw: ProveItConfigInput | Record<string, unknown>,
  baseDir: string,
): ProveItConfig {
  const merged = { ...DEFAULTS, ...raw } as Record<string, unknown>;
  const errors: string[] = [];

  const agent = merged.agent as string;
  if (!(AGENTS as readonly string[]).includes(agent)) {
    errors.push(`"agent" must be one of ${AGENTS.join(', ')} (got "${agent}")`);
  }
  if (agent === 'command' && !merged.agentCommand) {
    errors.push('"agentCommand" is required when agent is "command"');
  }
  if (!Number.isInteger(merged.runsPerArm) || (merged.runsPerArm as number) < 1) {
    errors.push('"runsPerArm" must be an integer >= 1');
  }
  if (!Number.isInteger(merged.parallel) || (merged.parallel as number) < 1) {
    errors.push('"parallel" must be an integer >= 1');
  }
  if (!Array.isArray(merged.arms) || merged.arms.length < 2) {
    errors.push('"arms" must be an array with at least 2 arms (e.g. baseline + skill)');
  }
  if (!Array.isArray(merged.tasks) || merged.tasks.length < 1) {
    errors.push('"tasks" must be a non-empty array');
  }

  const repo = path.resolve(baseDir, typeof merged.repo === 'string' && merged.repo ? merged.repo : '.');
  const configDir = baseDir;

  const armNames = new Set<string>();
  const normalizedArms: ArmConfig[] = [];
  (Array.isArray(merged.arms) ? merged.arms : []).forEach((rawArm: unknown, i: number) => {
    if (!rawArm || typeof rawArm !== 'object') {
      errors.push(`arms[${i}] must be an object`);
      return;
    }
    const arm = { ...(rawArm as Record<string, unknown>) } as unknown as ArmConfig;
    if (!arm.name) errors.push(`arms[${i}].name is required`);
    if (armNames.has(arm.name)) errors.push(`duplicate arm name "${arm.name}"`);
    armNames.add(arm.name);
    if (!(ARM_TYPES as readonly string[]).includes(arm.type)) {
      errors.push(`arms[${i}].type must be one of ${ARM_TYPES.join(', ')}`);
    }
    if (arm.type === 'claude-md') {
      arm.path = arm.path ? path.resolve(baseDir, arm.path) : path.join(repo, 'CLAUDE.md');
    }
    if (arm.type === 'skill') {
      if (!arm.source) {
        errors.push(`arms[${i}].source is required for skill arms (local folder or github "owner/repo[/sub/path]")`);
      }
      if (arm.source && isLocalPath(arm.source)) {
        arm.source = path.resolve(baseDir, arm.source);
      }
      if (arm.withClaudeMd) {
        arm.claudeMdPath = typeof arm.withClaudeMd === 'string'
          ? path.resolve(baseDir, arm.withClaudeMd)
          : path.join(repo, 'CLAUDE.md');
      }
    }
    if (arm.type === 'files') {
      if (!arm.files || typeof arm.files !== 'object' || Array.isArray(arm.files)) {
        errors.push(`arms[${i}].files must map workspace paths to local files`);
      } else {
        const resolvedFiles: Record<string, string> = {};
        for (const k of Object.keys(arm.files)) {
          resolvedFiles[k] = path.resolve(baseDir, arm.files[k]);
        }
        arm.files = resolvedFiles;
      }
    }
    normalizedArms.push(arm);
  });

  const taskIds = new Set<string>();
  const normalizedTasks: TaskSpec[] = [];
  (Array.isArray(merged.tasks) ? merged.tasks : []).forEach((rawTask: unknown, i: number) => {
    if (!rawTask || typeof rawTask !== 'object') {
      errors.push(`tasks[${i}] must be an object`);
      return;
    }
    const t = { ...(rawTask as Record<string, unknown>) } as unknown as TaskSpec;
    if (!t.id) t.id = `task-${i + 1}`;
    if (taskIds.has(t.id)) errors.push(`duplicate task id "${t.id}"`);
    taskIds.add(t.id);
    if (!t.prompt || typeof t.prompt !== 'string') errors.push(`tasks[${i}].prompt is required`);
    if (!t.verify || typeof t.verify !== 'string') errors.push(`tasks[${i}].verify (a shell command, exit 0 = pass) is required`);
    if (t.hiddenTests && (!t.hiddenTests.ref || !Array.isArray(t.hiddenTests.paths))) {
      errors.push(`tasks[${i}].hiddenTests must be {"ref": "<git ref>", "paths": [..]}`);
    }
    normalizedTasks.push(t);
  });

  let compareTo = typeof merged.compareTo === 'string' && merged.compareTo ? merged.compareTo : null;
  if (compareTo && !armNames.has(compareTo)) {
    errors.push(`"compareTo" refers to unknown arm "${compareTo}"`);
  }
  if (!compareTo && normalizedArms.length) {
    compareTo = normalizedArms[0].name;
  }

  if (errors.length) {
    throw new ConfigValidationError(errors);
  }

  return {
    ...(merged as unknown as Omit<ProveItConfig, 'repo' | 'configDir' | 'arms' | 'tasks' | 'compareTo'>),
    repo,
    configDir,
    arms: normalizedArms,
    tasks: normalizedTasks,
    compareTo: compareTo || normalizedArms[0].name,
  };
}

export function isLocalPath(s: string): boolean {
  return s.startsWith('.') || s.startsWith('/') || s.startsWith('~') || /^[A-Za-z]:[\\/]/.test(s) || fs.existsSync(s);
}

export function exampleConfig({ verify = 'npm test', tasks }: ExampleConfigOptions = {}): ProveItConfigInput & { tasks: TaskSpec[] } {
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
