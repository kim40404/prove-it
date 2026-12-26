import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { analyze } from './analyze.js';
import {
  CONFIG_FILE,
  ConfigValidationError,
  exampleConfig,
  loadConfig,
  normalizeConfig,
  type ArmConfig,
  type ProveItConfig,
  type TaskSpec,
} from './config.js';
import { writeReports, type ExperimentMeta } from './report.js';
import { loadResults, planCells, runExperiment } from './run.js';
import { tasksFromGit } from './tasks.js';
import { run, slug } from './util.js';
import { isGitRepo } from './workspace.js';

export interface WizardOptions {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  cwd?: string;
  openBrowser?: boolean;
}

interface PromptSession {
  ask(promptText: string): Promise<string>;
  close(): void;
}

/**
 * Buffered prompt wrapper over node:readline/promises so both interactive TTYs
 * and multi-line piped stdin streams work deterministically across async steps.
 */
function createPromptSession(
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
): PromptSession {
  const isTty = Boolean(
    (input as NodeJS.ReadStream).isTTY && (output as NodeJS.WriteStream).isTTY,
  );
  const rl = createInterface({
    input,
    output,
    terminal: isTty,
  });

  const queuedLines: string[] = [];
  const waiting: Array<(line: string) => void> = [];
  let closed = false;

  rl.on('line', (line: string) => {
    const next = waiting.shift();
    if (next) next(line);
    else queuedLines.push(line);
  });

  rl.on('close', () => {
    closed = true;
    while (waiting.length > 0) {
      const next = waiting.shift();
      if (next) next('');
    }
  });

  return {
    async ask(promptText: string): Promise<string> {
      if (isTty) {
        rl.setPrompt(promptText);
        rl.prompt();
      } else {
        output.write(promptText);
      }
      if (queuedLines.length > 0) {
        const line = queuedLines.shift() ?? '';
        if (!isTty) output.write('\n');
        return line.trim();
      }
      if (closed) {
        if (!isTty) output.write('\n');
        return '';
      }
      const line = await new Promise<string>((resolve) => {
        waiting.push(resolve);
      });
      if (!isTty) output.write('\n');
      return line.trim();
    },
    close(): void {
      rl.close();
    },
  };
}

/** Auto-detect the repository's default test command ("npm test" or "pytest"). */
export function detectTestCommand(cwd: string): string {
  const pkgPath = path.join(cwd, 'package.json');
  let hasPkg = false;
  if (fs.existsSync(pkgPath)) {
    hasPkg = true;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
      };
      const testScript = pkg.scripts?.test;
      if (testScript && !testScript.includes('no test specified')) {
        return 'npm test';
      }
    } catch {
      return 'npm test';
    }
  }

  const pythonMarkers = [
    'pyproject.toml',
    'pytest.ini',
    'setup.py',
    'setup.cfg',
    'requirements.txt',
  ];
  if (pythonMarkers.some((m) => fs.existsSync(path.join(cwd, m)))) {
    return 'pytest';
  }

  return hasPkg ? 'npm test' : 'npm test';
}

function findLatestResultsDir(cwd: string): string {
  const base = path.join(cwd, '.prove-it');
  if (!fs.existsSync(base)) return '.';
  try {
    const entries = fs
      .readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(base, d.name, 'results.jsonl')))
      .map((d) => d.name)
      .sort()
      .reverse();
    if (entries.length > 0) {
      return path.join('.prove-it', entries[0]);
    }
  } catch {
    // ignore and fallback
  }
  return '.';
}

function tryOpenFile(filePath: string): void {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${filePath}"`
      : process.platform === 'darwin'
        ? `open "${filePath}"`
        : `xdg-open "${filePath}"`;
  void run(cmd, { timeoutMs: 5000 }).catch(() => undefined);
}

const WIZARD_MENU = [
  '',
  'prove-it — Interactive Guided Benchmark Wizard',
  'Statistical A/B testing for Prompts, Skills, CLAUDE.md & MCP configs',
  '',
  '  1) Auto-create an A/B benchmark from your recent git commits (init --from-git)',
  '  2) Run the A/B experiment & open statistical HTML report (run)',
  '  3) Validate an existing prove-it.config.json (validate)',
  '  4) Regenerate HTML report & SVG badge from saved results (report)',
  '',
].join('\n');

export async function runWizard(options: WizardOptions = {}): Promise<number> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const isInteractiveTty = Boolean(
    (input as NodeJS.ReadStream).isTTY && (output as NodeJS.WriteStream).isTTY,
  );
  const shouldOpenBrowser = options.openBrowser ?? (isInteractiveTty && !process.env.CI);

  const writeLine = (msg = ''): void => {
    output.write(msg + '\n');
  };

  const session = createPromptSession(input, output);
  try {
    writeLine(WIZARD_MENU);
    const rawChoice = await session.ask('Choose an action [1-4] (default: 1): ');
    const choice = rawChoice || '1';

    if (choice === '1') {
      const defaultVerify = detectTestCommand(cwd);
      const rawCount = await session.ask('How many recent git commits to scan? (default: 5): ');
      const parsedCount = Number.parseInt(rawCount, 10);
      const count = Number.isFinite(parsedCount) && parsedCount >= 1 ? parsedCount : 5;

      const rawVerify = await session.ask(`Test command to verify solutions (default: ${defaultVerify}): `);
      const verify = rawVerify || defaultVerify;

      const rawTarget = await session.ask(
        'Optional skill or CLAUDE.md path / GitHub owner/repo/path (press Enter to skip): ',
      );

      let tasks: TaskSpec[] | undefined;
      if (await isGitRepo(cwd)) {
        tasks = await tasksFromGit(cwd, { count, verify });
        if (!tasks.length) {
          writeLine('Note: No recent commit touched both source and test files; creating an example task instead.');
        }
      } else {
        writeLine('Note: Current folder is not a git repository; creating an example task instead.');
      }

      const cfg = exampleConfig({ verify, tasks: tasks?.length ? tasks : undefined });
      const hasLocalClaudeMd = fs.existsSync(path.join(cwd, 'CLAUDE.md'));

      if (rawTarget) {
        const normalizedTarget = rawTarget.replace(/\\/g, '/');
        const lower = normalizedTarget.toLowerCase();
        if (lower.endsWith('.md') && !lower.endsWith('/skill.md') && lower !== 'skill.md') {
          const baseName = path.basename(normalizedTarget, path.extname(normalizedTarget));
          const armName = lower === 'claude.md' ? 'my-claude-md' : slug(baseName);
          cfg.arms = [
            { name: 'baseline', type: 'baseline' },
            { name: armName === 'baseline' ? 'candidate-md' : armName, type: 'claude-md', path: rawTarget },
          ];
        } else {
          const skillSource =
            lower.endsWith('/skill.md') || lower === 'skill.md'
              ? path.dirname(rawTarget)
              : rawTarget;
          const derivedName =
            skillSource.replace(/\\/g, '/').split('/').filter(Boolean).pop() || 'skill';
          cfg.arms[2].source = skillSource;
          cfg.arms[2].name = derivedName === 'baseline' ? 'candidate-skill' : derivedName;
          if (!hasLocalClaudeMd) {
            cfg.arms.splice(1, 1);
          }
        }
      } else if (!hasLocalClaudeMd) {
        cfg.arms.splice(1, 1);
      }

      const configPath = path.join(cwd, CONFIG_FILE);
      fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + '\n');

      const giPath = path.join(cwd, '.gitignore');
      const giText = fs.existsSync(giPath) ? fs.readFileSync(giPath, 'utf8') : '';
      if (!giText.split(/\r?\n/).includes('.prove-it/')) {
        fs.appendFileSync(giPath, `${giText && !giText.endsWith('\n') ? '\n' : ''}.prove-it/\n`);
      }

      writeLine(
        `✔ Created ${CONFIG_FILE} with ${cfg.tasks.length} task(s) and arms: ${cfg.arms.map((a) => a.name).join(', ')}`,
      );
      writeLine('  Next step: run `npx prove-it-cli run` (or select option 2 in `prove-it wizard`).');
      return 0;
    }

    if (choice === '2') {
      const rawCfg = await session.ask(`Config path (default: ${CONFIG_FILE}): `);
      const configPath = path.resolve(cwd, rawCfg || CONFIG_FILE);
      const cfg = loadConfig(configPath);
      const { outDir, analysis, md } = await runExperiment(cfg);
      const reportHtml = path.join(outDir, 'report.html');
      writeLine('\n' + md);
      writeLine(`Report: ${reportHtml}`);
      for (const name of Object.keys(analysis.comparisons)) {
        writeLine(`Badge:  ${path.join(outDir, `badge-${name.replace(/[^a-z0-9_-]+/gi, '-')}.svg`)}`);
      }
      if (shouldOpenBrowser) {
        tryOpenFile(reportHtml);
      }
      return 0;
    }

    if (choice === '3') {
      const rawCfg = await session.ask(`Config path to validate (default: ${CONFIG_FILE}): `);
      const configPath = path.resolve(cwd, rawCfg || CONFIG_FILE);
      try {
        const cfg = loadConfig(configPath);
        const cells = planCells(cfg);
        writeLine(`✔ ${path.basename(configPath)} is valid.`);
        writeLine(`  Repo:      ${cfg.repo}`);
        writeLine(`  Agent:     ${cfg.agent}${cfg.model ? ` (${cfg.model})` : ''}`);
        writeLine(`  Arms (${cfg.arms.length}):  ${cfg.arms.map((a) => `${a.name} [${a.type}]`).join(', ')}`);
        writeLine(`  Tasks (${cfg.tasks.length}): ${cfg.tasks.map((t) => t.id).join(', ')}`);
        writeLine(`  Planned:   ${cells.length} total runs (compareTo: "${cfg.compareTo}")`);
        return 0;
      } catch (e: unknown) {
        if (e instanceof ConfigValidationError) {
          writeLine(`✖ Invalid configuration in ${path.basename(configPath)}:`);
          for (const issue of e.validation) {
            writeLine(`  - ${issue}`);
          }
          return 2;
        }
        const msg = e instanceof Error ? e.message : String(e);
        writeLine(`✖ ${msg}`);
        return 2;
      }
    }

    if (choice === '4') {
      const defaultDir = findLatestResultsDir(cwd);
      const rawDir = await session.ask(`Saved results directory (default: ${defaultDir}): `);
      const dir = path.resolve(cwd, rawDir || defaultDir);
      const results = loadResults(dir);

      let cfg: ProveItConfig;
      const savedConfigPath = path.join(dir, 'config.json');
      if (fs.existsSync(savedConfigPath)) {
        cfg = JSON.parse(fs.readFileSync(savedConfigPath, 'utf8')) as ProveItConfig;
      } else {
        const uniqueArms = Array.from(new Set(results.map((r) => r.arm)));
        const arms: ArmConfig[] = uniqueArms.map((name) => ({ name, type: 'baseline' }));
        const uniqueTasks = Array.from(new Set(results.map((r) => r.task)));
        cfg = normalizeConfig(
          {
            repo: cwd,
            arms: arms.length >= 2 ? arms : [{ name: 'baseline', type: 'baseline' }, { name: 'candidate', type: 'baseline' }],
            tasks: uniqueTasks.map((id) => ({ id, prompt: id, verify: 'true' })),
          },
          cwd,
        );
      }

      const analysis = analyze(results, cfg);
      const meta: ExperimentMeta = {
        agent: cfg.agent,
        model: cfg.model,
        tasks: cfg.tasks.length,
        runsPerArm: cfg.runsPerArm,
        date: new Date().toISOString(),
      };
      const { md, badges } = writeReports(dir, analysis, meta, results);
      writeLine(md);
      writeLine(`Report: ${path.join(dir, 'report.html')}`);
      for (const badgePath of Object.values(badges)) {
        writeLine(`Badge:  ${badgePath}`);
      }
      return 0;
    }

    writeLine(`✖ Invalid selection "${choice}". Please choose 1, 2, 3, or 4.`);
    return 2;
  } finally {
    session.close();
  }
}
