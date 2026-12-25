import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeConfig } from '../dist/config.js';
import { runExperiment } from '../dist/run.js';
import { tasksFromGit } from '../dist/tasks.js';
import { main } from '../dist/cli.js';

process.env.PROVE_IT_QUIET = '1';
const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-e2e-'));
  g(dir, 'init', '-q');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'src/math.js'), 'export const add = (a, b) => a + b;\n');
  fs.writeFileSync(path.join(dir, 'test/check.js'), "import assert from 'node:assert';\nimport * as m from '../src/math.js';\nassert.equal(m.add(2, 3), 5);\n");
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Rules\nAlways implement what the commit message says.\n');
  g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'initial');
  fs.writeFileSync(path.join(dir, 'src/math.js'), 'export const add = (a, b) => a + b;\nexport const multiply = (a, b) => a * b;\n');
  fs.appendFileSync(path.join(dir, 'test/check.js'), 'assert.equal(m.multiply(4, 5), 20);\n');
  g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'Add multiply function');
  fs.writeFileSync(path.join(dir, 'README.md'), 'docs only\n');
  g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'docs');
  return dir;
}

// Fake agent: solves the task only when CLAUDE.md is present, and records what it could see.
const AGENT = `
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const seen = ['CLAUDE.md', '.claude/skills/tiny/SKILL.md', 'AGENTS.md'].map((f) => f + ':' + (fs.existsSync(f) ? 'yes' : 'no'));
fs.writeFileSync('seen.txt', seen.join('\\n') + '\\n');
const hiddenVisible = fs.readFileSync('test/check.js', 'utf8').includes('multiply');
fs.appendFileSync('seen.txt', 'hidden-test-visible:' + hiddenVisible + '\\n');
if (fs.existsSync('CLAUDE.md')) {
  const solved = execFileSync('git', ['-C', process.env.SRC_REPO, 'show', process.env.SOLUTION + ':src/math.js'], { encoding: 'utf8' });
  fs.writeFileSync('src/math.js', solved);
}
console.log(JSON.stringify({ cost_usd: fs.existsSync('CLAUDE.md') ? 0.01 : 0.03, input_tokens: 100, output_tokens: 10 }));
`;

test('tasksFromGit builds SWE-bench style tasks with hidden tests', async () => {
  const repo = makeRepo();
  const tasks = await tasksFromGit(repo, { count: 5, verify: 'node test/check.js' });
  assert.equal(tasks.length, 1, 'only the commit touching src+test qualifies');
  assert.match(tasks[0].prompt, /Add multiply function/);
  assert.deepEqual(tasks[0].hiddenTests.paths, ['test/check.js']);
  assert.equal(tasks[0].base, g(repo, 'rev-parse', 'HEAD~2'));
});

test('full experiment in git worktrees: arms, stripping, hidden tests, stats, cleanup', async () => {
  const repo = makeRepo();
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-tools-'));
  fs.writeFileSync(path.join(tools, 'agent.mjs'), AGENT);
  fs.mkdirSync(path.join(tools, 'tiny'));
  fs.writeFileSync(path.join(tools, 'tiny/SKILL.md'), '---\nname: tiny\ndescription: test\n---\nBe brief.\n');
  const tasks = await tasksFromGit(repo, { count: 5, verify: 'node test/check.js' });
  process.env.SRC_REPO = repo;
  process.env.SOLUTION = g(repo, 'rev-parse', 'HEAD~1');

  const cfg = normalizeConfig({
    repo,
    agent: 'command',
    agentCommand: `node ${path.join(tools, 'agent.mjs')}`,
    runsPerArm: 3,
    parallel: 3,
    arms: [
      { name: 'baseline', type: 'baseline' },
      { name: 'rules', type: 'claude-md', path: path.join(repo, 'CLAUDE.md') },
      { name: 'tiny', type: 'skill', source: path.join(tools, 'tiny') },
    ],
    tasks,
  }, tools);

  const before = g(repo, 'status', '--porcelain');
  const out = path.join(tools, 'out');
  const { results, analysis } = await runExperiment(cfg, { outDir: out });

  assert.equal(results.length, 9);
  assert.ok(results.every((r) => !r.error), results.map((r) => r.error).filter(Boolean).join('\n'));
  const by = (arm) => results.filter((r) => r.arm === arm);
  assert.ok(by('baseline').every((r) => !r.passed), 'baseline must fail: no CLAUDE.md, hidden test needs multiply');
  assert.ok(by('rules').every((r) => r.passed), 'rules arm must pass');
  assert.ok(by('tiny').every((r) => !r.passed));
  // instruction files were stripped from baseline, skill installed only in the skill arm
  assert.match(by('baseline')[0].patch, /\+CLAUDE\.md:no/);
  assert.match(by('rules')[0].patch, /\+CLAUDE\.md:yes/);
  assert.match(by('tiny')[0].patch, /\+\.claude\/skills\/tiny\/SKILL\.md:yes/);
  assert.match(by('baseline')[0].patch, /hidden-test-visible:false/, 'hidden tests must not be visible to the agent');
  // the agent's diff is measured without the arm's setup files
  assert.ok(!by('rules')[0].patch.includes('Always implement'), 'CLAUDE.md setup must not count as agent diff');
  assert.equal(by('rules')[0].linesAdded, 1 + 4, 'multiply line + 4 lines of seen.txt');

  assert.equal(analysis.comparisons.rules.verdict, 'PROVEN');
  assert.equal(analysis.comparisons.rules.passed.outcome, 'better');
  assert.equal(analysis.comparisons.tiny.verdict, 'INCONCLUSIVE');
  assert.ok(fs.readFileSync(path.join(out, 'report.html'), 'utf8').includes('PROVEN'));
  assert.ok(fs.existsSync(path.join(out, 'badge-rules.svg')));
  assert.equal(fs.readFileSync(path.join(out, 'results.jsonl'), 'utf8').trim().split('\n').length, 9);

  // user's checkout untouched, no worktrees left behind
  assert.equal(g(repo, 'status', '--porcelain'), before);
  assert.equal(g(repo, 'worktree', 'list').split('\n').length, 1);
});

test('report command regenerates from results', async () => {
  const repo = makeRepo();
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-rep-'));
  fs.writeFileSync(path.join(tools, 'agent.mjs'), AGENT);
  process.env.SRC_REPO = repo;
  process.env.SOLUTION = g(repo, 'rev-parse', 'HEAD~1');
  const cfg = normalizeConfig({
    repo, agent: 'command', agentCommand: `node ${path.join(tools, 'agent.mjs')}`, runsPerArm: 2,
    arms: [{ name: 'baseline', type: 'baseline' }, { name: 'rules', type: 'claude-md' }],
    tasks: [{ id: 't', prompt: 'p', verify: 'node test/check.js' }],
  }, tools);
  const out = path.join(tools, 'out');
  await runExperiment(cfg, { outDir: out });
  fs.rmSync(path.join(out, 'report.html'));
  const log = console.log; console.log = () => {};
  const code = await main(['report', out]);
  console.log = log;
  assert.equal(code, 0);
  assert.ok(fs.existsSync(path.join(out, 'report.html')));
});

test('non-git folders are copied, never modified', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-plain-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'original\n');
  const cfg = normalizeConfig({
    repo: dir, agent: 'command', agentCommand: 'node -e "require(\'fs\').writeFileSync(\'a.txt\',\'changed\\n\')"', runsPerArm: 1,
    arms: [{ name: 'baseline', type: 'baseline' }, { name: 'b2', type: 'files', files: {} }],
    tasks: [{ id: 't', prompt: 'change a', verify: `node -e "process.exit(require('fs').readFileSync('a.txt','utf8').includes('changed')?0:1)"` }],
  }, dir);
  const { results } = await runExperiment(cfg, { outDir: path.join(os.tmpdir(), 'prove-it-plain-out-' + Date.now()) });
  assert.ok(results.every((r) => r.passed), JSON.stringify(results.map((r) => r.error)));
  assert.equal(results[0].linesChanged, 2);
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'original\n');

  // A non-git subproject inside a parent git repo must also be copied, not turned into a parent worktree.
  const parentRepo = makeRepo();
  const sub = path.join(parentRepo, 'examples', 'subproject');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, 'only-in-sub.txt'), 'v1\n');
  const subCfg = normalizeConfig({
    repo: sub, agent: 'command', agentCommand: 'node -e "require(\'fs\').writeFileSync(\'only-in-sub.txt\',\'v2\\n\')"', runsPerArm: 1,
    arms: [{ name: 'baseline', type: 'baseline' }, { name: 'b2', type: 'files', files: {} }],
    tasks: [{ id: 'sub', prompt: 'update', verify: `node -e "process.exit(require('fs').readFileSync('only-in-sub.txt','utf8').trim()==='v2'?0:1)"` }],
  }, sub);
  const subRes = await runExperiment(subCfg, { outDir: path.join(os.tmpdir(), 'prove-it-sub-out-' + Date.now()) });
  assert.ok(subRes.results.every((r) => r.passed), JSON.stringify(subRes.results.map((r) => r.verifyOutput || r.error)));
});

test('cli: invalid config exits 2, help exits 0', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-cli-'));
  fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify({ arms: [], tasks: [] }));
  const err = console.error; console.error = () => {};
  const log = console.log; console.log = () => {};
  assert.equal(await main(['run', '-c', path.join(dir, 'bad.json')]), 2);
  assert.equal(await main(['--help']), 0);
  assert.equal(await main(['nope']), 2);
  console.error = err; console.log = log;
});

test('cli init --from-git writes config and .gitignore entry', async () => {
  const repo = makeRepo();
  const log = console.log; console.log = () => {};
  const code = await main(['init', '--from-git', '3', '--verify', 'node test/check.js', '--skill', 'someone/cool-skill/skills/cool', '-c', path.join(repo, 'prove-it.config.json')]);
  console.log = log;
  assert.equal(code, 0);
  const cfg = JSON.parse(fs.readFileSync(path.join(repo, 'prove-it.config.json'), 'utf8'));
  assert.equal(cfg.tasks.length, 1);
  assert.deepEqual(cfg.arms.map((a) => a.name), ['baseline', 'my-claude-md', 'cool']);
  assert.match(fs.readFileSync(path.join(repo, '.gitignore'), 'utf8'), /\.prove-it\//);
});

test('a broken agent stops the run early with its error, and never counts as a pass', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-broken-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x\n');
  const cfg = normalizeConfig({
    repo: dir, agent: 'command', agentCommand: 'node -e "console.error(\'Invalid API key\'); process.exit(1)"', runsPerArm: 4,
    arms: [{ name: 'baseline', type: 'baseline' }, { name: 'b', type: 'files', files: {} }],
    tasks: [{ id: 't', prompt: 'p', verify: 'node -e "process.exit(0)"' }],
  }, dir);
  await assert.rejects(runExperiment(cfg, { outDir: path.join(dir, 'out') }), /Stopped early[\s\S]*Invalid API key/);
  const rows = fs.readFileSync(path.join(dir, 'out', 'results.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(rows.length >= 3 && rows.length < 8);
  assert.ok(rows.every((r) => !r.passed && r.agentFailed));
});
