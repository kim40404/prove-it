import fs from 'node:fs';
import path from 'node:path';
import { analyze } from './analyze.js';
import {
  CONFIG_FILE,
  loadConfig,
  exampleConfig,
  type AgentKind,
  type ProveItConfig,
  type TaskSpec,
} from './config.js';
import { renderMarkdownSummary, writeReports, type ExperimentMeta } from './report.js';
import { runExperiment, planCells, loadResults } from './run.js';
import { tasksFromGit } from './tasks.js';
import { isGitRepo } from './workspace.js';
import { startMcpServer } from './mcp-server.js';
import { runWizard } from './wizard.js';

export interface ParsedCliArgs {
  _: string[];
  config?: string;
  version?: boolean | string;
  help?: boolean | string;
  force?: boolean | string;
  verify?: boolean | string;
  fromGit?: boolean | string;
  skill?: boolean | string;
  runs?: boolean | string;
  parallel?: boolean | string;
  agent?: boolean | string;
  model?: boolean | string;
  tasks?: boolean | string;
  out?: boolean | string;
  format?: boolean | string;
  keep?: boolean | string;
  [key: string]: string | boolean | string[] | undefined;
}

const HELP = `prove-it — does that skill / CLAUDE.md / MCP actually help on YOUR repo? Prove it.

Usage
  prove-it wizard
  prove-it init     [--from-git N] [--verify "npm test"] [--skill owner/repo/path] [--force]
  prove-it validate [-c prove-it.config.json]
  prove-it plan     [-c prove-it.config.json]
  prove-it run      [-c prove-it.config.json] [--runs N] [--parallel N] [--agent claude|codex|command]
                    [--skill owner/repo/path] [--out DIR] [--keep]
  prove-it report   <results-dir> [--format markdown]
  prove-it mcp
  prove-it --help | --version

Examples
  npx prove-it init --from-git 5 --verify "npm test" --skill DietrichGebert/ponytail/skills/ponytail
  npx prove-it run --runs 5 --parallel 2
  npx prove-it report .prove-it/2026-12-24_10-00-00

Every run happens in a throw-away git worktree. Your working copy is never touched.
Exit code of "run": 0 = finished (any verdict), 2 = config error, 1 = crash.`;

export function parseArgs(argv: readonly string[]): ParsedCliArgs {
  const args: ParsedCliArgs = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-c') {
      args.config = argv[++i];
      continue;
    }
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      const key = k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      if (v !== undefined) args[key] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) args[key] = argv[++i];
      else args[key] = true;
      continue;
    }
    args._.push(a);
  }
  return args;
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  const args = parseArgs(argv);
  const cmd = args._[0];
  if (args.version) {
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    console.log(pkg.version);
    return 0;
  }
  if (args.help || cmd === 'help') {
    console.log(HELP);
    return 0;
  }
  if (argv.length === 0) {
    if (Boolean(process.stdin.isTTY && process.stdout.isTTY)) {
      return await runWizard();
    }
    console.log(HELP);
    return 0;
  }
  if (!cmd) {
    console.log(HELP);
    return 0;
  }

  try {
    if (cmd === 'wizard') return await runWizard();
    if (cmd === 'mcp') {
      await startMcpServer();
      return 0;
    }
    if (cmd === 'init') return await cmdInit(args);
    if (cmd === 'validate') return cmdValidate(args);
    if (cmd === 'plan') return cmdPlan(args);
    if (cmd === 'run') return await cmdRun(args);
    if (cmd === 'report') return cmdReport(args);
    console.error(`Unknown command "${cmd}".\n\n${HELP}`);
    return 2;
  } catch (e: unknown) {
    const err = e as { message?: string; validation?: string[] };
    console.error(`\n✖ ${err?.message ?? String(e)}`);
    return err?.validation ? 2 : 1;
  }
}

async function cmdInit(args: ParsedCliArgs): Promise<number> {
  const file = path.resolve(typeof args.config === 'string' ? args.config : CONFIG_FILE);
  if (fs.existsSync(file) && !args.force) {
    console.error(`${path.basename(file)} already exists (use --force to overwrite).`);
    return 2;
  }
  const verify = typeof args.verify === 'string' ? args.verify : 'npm test';
  let tasks: TaskSpec[] | undefined;
  if (args.fromGit) {
    const repo = path.dirname(file);
    if (!(await isGitRepo(repo))) throw new Error('--from-git needs a git repository');
    tasks = await tasksFromGit(repo, { count: Number(args.fromGit) || 5, verify });
    if (!tasks.length) console.error('No commit touched both source and test files; wrote an example task instead.');
  }
  const cfg = exampleConfig({ verify, tasks: tasks?.length ? tasks : undefined });
  if (typeof args.skill === 'string') {
    cfg.arms[2].source = args.skill;
    cfg.arms[2].name = args.skill.split('/').filter(Boolean).pop() || 'skill';
  }
  if (!fs.existsSync(path.join(path.dirname(file), 'CLAUDE.md'))) {
    cfg.arms.splice(1, 1); // no CLAUDE.md to compare
  }
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
  const gi = path.join(path.dirname(file), '.gitignore');
  const giText = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  if (!giText.split('\n').includes('.prove-it/')) {
    fs.appendFileSync(gi, `${giText && !giText.endsWith('\n') ? '\n' : ''}.prove-it/\n`);
  }
  console.log(`✔ wrote ${path.basename(file)} with ${cfg.tasks.length} task(s) and arms: ${cfg.arms.map((a) => a.name).join(', ')}`);
  console.log('  Edit the tasks, then: npx prove-it plan  →  npx prove-it run');
  return 0;
}

function applyOverrides(cfg: ProveItConfig, args: ParsedCliArgs): ProveItConfig {
  if (args.runs) cfg.runsPerArm = Number(args.runs);
  if (args.parallel) cfg.parallel = Number(args.parallel);
  if (typeof args.agent === 'string') cfg.agent = args.agent as AgentKind;
  if (typeof args.model === 'string') cfg.model = args.model;
  if (typeof args.skill === 'string') {
    cfg.arms = cfg.arms.filter((a) => a.type !== 'skill');
    cfg.arms.push({
      name: args.skill.split('/').filter(Boolean).pop() || 'skill',
      type: 'skill',
      source: args.skill,
    });
  }
  if (args.tasks) {
    const only = new Set(String(args.tasks).split(','));
    cfg.tasks = cfg.tasks.filter((t) => only.has(t.id));
  }
  return cfg;
}

function cmdValidate(args: ParsedCliArgs): number {
  const target = typeof args.config === 'string' ? args.config : args._[1] || CONFIG_FILE;
  const cfg = loadConfig(target);
  const cells = planCells(cfg);
  console.log(
    `✔ Valid config (${path.basename(target)}): ${cfg.arms.length} arms (${cfg.arms.map((a) => a.name).join(', ')}), ${cfg.tasks.length} task(s), ${cells.length} planned runs`,
  );
  return 0;
}

function cmdPlan(args: ParsedCliArgs): number {
  const cfg = applyOverrides(loadConfig(typeof args.config === 'string' ? args.config : CONFIG_FILE), args);
  const cells = planCells(cfg);
  console.log(`Repo:   ${cfg.repo}`);
  console.log(`Agent:  ${cfg.agent}${cfg.model ? ` (${cfg.model})` : ''}`);
  console.log(`Arms:   ${cfg.arms.map((a) => `${a.name} [${a.type}${a.source ? ': ' + a.source : ''}]`).join(', ')}`);
  console.log(`Tasks:  ${cfg.tasks.map((t) => t.id).join(', ')}`);
  console.log(`Runs:   ${cells.length} total (${cfg.tasks.length} × ${cfg.arms.length} × ${cfg.runsPerArm}), parallel ${cfg.parallel}`);
  console.log(`Ref:    deltas are measured against "${cfg.compareTo}"`);
  if (cfg.runsPerArm * cfg.tasks.length < 10) {
    console.log('\nTip: fewer than 10 runs per arm rarely gives a significant result. Aim for 20+.');
  }
  return 0;
}

async function cmdRun(args: ParsedCliArgs): Promise<number> {
  const cfg = applyOverrides(loadConfig(typeof args.config === 'string' ? args.config : CONFIG_FILE), args);
  const { outDir, analysis, md } = await runExperiment(cfg, {
    outDir: typeof args.out === 'string' ? path.resolve(args.out) : undefined,
    keep: Boolean(args.keep),
  });
  console.log('\n' + md);
  console.log(`Report: ${path.join(outDir, 'report.html')}`);
  for (const name of Object.keys(analysis.comparisons)) {
    console.log(`Badge:  ${path.join(outDir, `badge-${name.replace(/[^a-z0-9_-]+/gi, '-')}.svg`)}`);
  }
  return 0;
}

function cmdReport(args: ParsedCliArgs): number {
  if (args.format !== undefined && args.format !== 'markdown') {
    console.error('Use --format markdown to print a PR summary.');
    return 2;
  }
  const dir = path.resolve(args._[1] || '.');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')) as ProveItConfig;
  const results = loadResults(dir);
  const analysis = analyze(results, cfg);
  if (args.format === 'markdown') {
    console.log(renderMarkdownSummary(analysis));
    return 0;
  }
  const meta: ExperimentMeta = {
    agent: cfg.agent,
    model: cfg.model,
    tasks: cfg.tasks.length,
    runsPerArm: cfg.runsPerArm,
    date: new Date().toISOString(),
  };
  const { md } = writeReports(dir, analysis, meta, results);
  console.log(md);
  console.log(`Report: ${path.join(dir, 'report.html')}`);
  return 0;
}
