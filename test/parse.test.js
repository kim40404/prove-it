import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseClaudeJson, parseCodexJsonl, parseCommandStdout, claudeArgs } from '../dist/runners.js';
import { parseGithubSource } from '../dist/workspace.js';
import { normalizeConfig } from '../dist/config.js';
import { isTestPath } from '../dist/tasks.js';
import * as proveItApi from '../dist/index.js';

test('parses claude -p --output-format json', () => {
  const out = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 4, result: 'done', total_cost_usd: 0.1234,
    usage: { input_tokens: 100, cache_creation_input_tokens: 50, cache_read_input_tokens: 1000, output_tokens: 300 } });
  const r = parseClaudeJson(out);
  assert.equal(r.costUsd, 0.1234);
  assert.equal(r.inputTokens, 1150);
  assert.equal(r.outputTokens, 300);
  assert.equal(r.turns, 4);
  assert.equal(r.output, 'done');
});

test('parses claude stream array and garbage safely', () => {
  const arr = JSON.stringify([{ type: 'system' }, { type: 'result', total_cost_usd: 2, usage: { output_tokens: 5 } }]);
  assert.equal(parseClaudeJson(arr).costUsd, 2);
  assert.equal(parseClaudeJson('not json').costUsd, null);
  assert.equal(parseClaudeJson('log line\n{"total_cost_usd":0.5}').costUsd, 0.5);
});

test('claude args keep normal permission checks by default and never carry the prompt (stdin only)', () => {
  const a = claudeArgs({ model: 'sonnet', extraArgs: ['--max-turns', '30'] });
  assert.deepEqual(a, ['-p', '--output-format', 'json', '--setting-sources', 'project,local', '--model', 'sonnet', '--max-turns', '30']);
  assert.ok(!a.includes('--dangerously-skip-permissions'));
  assert.ok(!claudeArgs({ isolateUserConfig: false }).includes('--setting-sources'));

  const optIn = claudeArgs({ dangerouslySkipPermissions: true, model: 'sonnet' });
  assert.deepEqual(optIn, ['-p', '--output-format', 'json', '--dangerously-skip-permissions', '--setting-sources', 'project,local', '--model', 'sonnet']);
  const noDup = claudeArgs({ dangerouslySkipPermissions: true, extraArgs: ['--dangerously-skip-permissions'] });
  assert.equal(noDup.filter((x) => x === '--dangerously-skip-permissions').length, 1);
});

test('parses codex exec --json events', () => {
  const lines = [
    '{"type":"thread.started"}',
    '{"type":"item.completed","item":{"type":"agent_message","text":"fixed it"}}',
    '{"type":"turn.completed","usage":{"input_tokens":1200,"cached_input_tokens":300,"output_tokens":80}}',
    '{"type":"turn.completed","usage":{"input_tokens":800,"output_tokens":20}}',
  ].join('\n');
  const r = parseCodexJsonl(lines);
  assert.equal(r.inputTokens, 2000);
  assert.equal(r.outputTokens, 100);
  assert.equal(r.turns, 2);
  assert.equal(r.output, 'fixed it');
});

test('parses command runner metrics line', () => {
  const r = parseCommandStdout('working...\n{"cost_usd":0.02,"input_tokens":10,"output_tokens":3}');
  assert.equal(r.costUsd, 0.02);
  assert.equal(parseCommandStdout('no json').costUsd, null);
});

test('github source parsing', () => {
  assert.deepEqual(parseGithubSource('DietrichGebert/ponytail/skills/ponytail'), { owner: 'DietrichGebert', repo: 'ponytail', sub: 'skills/ponytail', ref: null });
  assert.deepEqual(parseGithubSource('https://github.com/a/b/tree/main/skills/x'), { owner: 'a', repo: 'b', sub: 'skills/x', ref: null });
  assert.deepEqual(parseGithubSource('a/b#v1.2'), { owner: 'a', repo: 'b', sub: '', ref: 'v1.2' });
  assert.equal(parseGithubSource('nope'), null);
});

test('config validation lists every problem', () => {
  assert.throws(() => normalizeConfig({ agent: 'gpt', arms: [{ name: 'a', type: 'baseline' }], tasks: [{}] }, '/tmp'), (e) => {
    assert.ok(e.validation.length >= 3, e.message);
    assert.match(e.message, /agent/);
    assert.match(e.message, /at least 2 arms/);
    assert.match(e.message, /prompt is required/);
    return true;
  });
  const ok = normalizeConfig({ arms: [{ name: 'b', type: 'baseline' }, { name: 's', type: 'skill', source: 'x/y' }], tasks: [{ prompt: 'p', verify: 'true' }] }, '/tmp');
  assert.equal(ok.compareTo, 'b');
  assert.equal(ok.tasks[0].id, 'task-1');
  assert.equal(ok.runsPerArm, 3);
});

test('test file detection', () => {
  for (const p of ['test/a.js', 'src/a.test.ts', 'pkg/__tests__/x.js', 'a_test.go', 'tests/test_x.py', 'src/b.spec.jsx']) assert.ok(isTestPath(p), p);
  for (const p of ['src/a.js', 'latest.js', 'contest/x.md']) assert.ok(!isTestPath(p), p);
});

test('public programmatic TypeScript API exports core entrypoints', () => {
  for (const fn of ['runExperiment', 'analyze', 'analyzeResults', 'writeReports', 'generateReports', 'loadConfig', 'normalizeConfig', 'tasksFromGit', 'bootstrapDiff', 'wilson', 'judge']) {
    assert.equal(typeof proveItApi[fn], 'function', `expected ${fn} to be exported as a function`);
  }
});

function detectPython3() {
  for (const bin of ['python3', 'python']) {
    const res = spawnSync(bin, ['--version'], { encoding: 'utf8', windowsHide: true });
    if (res.status === 0 && !res.error && /Python\s+3\./i.test(`${res.stdout || ''}${res.stderr || ''}`)) {
      return bin;
    }
  }
  return null;
}

test('python adapter --self-test and stdout JSON telemetry contract', (t) => {
  const py = detectPython3();
  if (!py) {
    t.skip('No working Python 3 interpreter found');
    return;
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const adapter = path.join(repoRoot, 'python', 'prove_it_adapter.py');
  const selfTestOut = execFileSync(py, [adapter, '--self-test'], { encoding: 'utf8', windowsHide: true });
  assert.match(selfTestOut, /prove_it_adapter self-test: OK/);

  const emitted = execFileSync(
    py,
    [adapter, '--emit', '--cost-usd', '0.042', '--input-tokens', '1250', '--output-tokens', '310', '--turns', '3'],
    { encoding: 'utf8', windowsHide: true },
  );
  const parsed = parseCommandStdout(`agent log line\n${emitted}`);
  assert.equal(parsed.costUsd, 0.042);
  assert.equal(parsed.inputTokens, 1250);
  assert.equal(parsed.outputTokens, 310);
  assert.equal(parsed.turns, 3);
});
