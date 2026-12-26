import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as proveItApi from '../dist/index.js';
import { main } from '../dist/cli.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'prove-it.js');

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
  }).trim();

function makeTempGitRepo({ withPyproject = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-mw-'));
  git(dir, 'init', '-q');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'src/calc.js'), 'export const add = (a, b) => a + b;\n');
  fs.writeFileSync(
    path.join(dir, 'test/calc.test.js'),
    "import assert from 'node:assert';\nimport * as c from '../src/calc.js';\nassert.equal(c.add(1, 2), 3);\n",
  );
  if (withPyproject) {
    fs.writeFileSync(path.join(dir, 'pyproject.toml'), '[project]\nname = "demo"\nversion = "0.1.0"\n');
  } else {
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'demo', type: 'module', scripts: { test: 'node test/calc.test.js' } }, null, 2) + '\n',
    );
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'initial commit');

  fs.writeFileSync(
    path.join(dir, 'src/calc.js'),
    'export const add = (a, b) => a + b;\nexport const sub = (a, b) => a - b;\n',
  );
  fs.appendFileSync(path.join(dir, 'test/calc.test.js'), 'assert.equal(c.sub(7, 2), 5);\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'Implement sub(a, b) helper');

  fs.writeFileSync(path.join(dir, 'NOTES.md'), 'non-code change\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'Update notes');
  return dir;
}

function runMcpStdio(messages, cwd = REPO_ROOT) {
  const input = messages.map((m) => JSON.stringify(m)).join('\n') + '\n';
  const res = spawnSync(process.execPath, [BIN_PATH, 'mcp'], {
    cwd,
    input,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  assert.equal(res.status, 0, `prove-it mcp exited ${res.status}: ${res.stderr}`);
  const lines = res.stdout.split(/\r?\n/).filter(Boolean);
  return lines.map((line) => {
    const parsed = JSON.parse(line);
    assert.equal(parsed.jsonrpc, '2.0', `stdout must be strict JSON-RPC 2.0: ${line}`);
    return parsed;
  });
}

test('mcp server: initialize (2024-11-05 & 2025-06-18), notifications/initialized, ping, and tools/list', () => {
  const responses = runMcpStdio([
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    },
    {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test2', version: '1.0' } },
    },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'ping',
    },
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/list',
    },
  ]);

  // notifications/initialized has no id and must NOT emit a response line
  assert.equal(responses.length, 4);
  assert.equal(responses[0].id, 1);
  assert.equal(responses[0].result.protocolVersion, '2024-11-05');
  assert.equal(responses[0].result.serverInfo.name, 'prove-it');
  assert.equal(responses[0].result.serverInfo.version, '0.1.2');

  assert.equal(responses[1].id, 2);
  assert.equal(responses[1].result.protocolVersion, '2025-06-18');

  assert.equal(responses[2].id, 3);
  assert.deepEqual(responses[2].result, {});

  assert.equal(responses[3].id, 4);
  const toolNames = responses[3].result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    'prove_it_validate_config',
    'prove_it_extract_git_tasks',
    'prove_it_summarize_results',
  ]);
});

test('mcp server: tools/call prove_it_validate_config returns structured arms, tasks, and errors', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-mcp-val-'));
  const validPath = path.join(dir, 'prove-it.config.json');
  const invalidPath = path.join(dir, 'broken.config.json');

  fs.writeFileSync(
    validPath,
    JSON.stringify({
      agent: 'claude',
      runsPerArm: 4,
      arms: [
        { name: 'baseline', type: 'baseline' },
        { name: 'candidate', type: 'skill', source: 'owner/repo/skills/candidate' },
      ],
      tasks: [{ id: 'fix-bug', prompt: 'Fix edge case in parser', verify: 'npm test' }],
    }),
  );
  fs.writeFileSync(invalidPath, JSON.stringify({ agent: 'unknown-agent', arms: [], tasks: [] }));

  const responses = runMcpStdio(
    [
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'prove_it_validate_config', arguments: { configPath: validPath } },
      },
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'prove_it_validate_config', arguments: { configPath: invalidPath } },
      },
    ],
    dir,
  );

  assert.equal(responses.length, 2);
  const validPayload = JSON.parse(responses[0].result.content[0].text);
  assert.equal(validPayload.valid, true);
  assert.deepEqual(validPayload.errors, []);
  assert.equal(validPayload.totalPlannedRuns, 8);
  assert.deepEqual(validPayload.arms.map((a) => a.name), ['baseline', 'candidate']);
  assert.equal(validPayload.tasks[0].id, 'fix-bug');

  const invalidPayload = JSON.parse(responses[1].result.content[0].text);
  assert.equal(invalidPayload.valid, false);
  assert.ok(invalidPayload.errors.length >= 3);
  assert.ok(invalidPayload.errors.some((e) => e.includes('agent')));
});

test('mcp server: tools/call prove_it_extract_git_tasks extracts SWE-bench held-out test tasks', () => {
  const repo = makeTempGitRepo();
  const responses = runMcpStdio([
    {
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: {
        name: 'prove_it_extract_git_tasks',
        arguments: { repoDir: repo, count: 5, verifyCommand: 'node test/calc.test.js' },
      },
    },
  ]);

  assert.equal(responses.length, 1);
  const payload = JSON.parse(responses[0].result.content[0].text);
  assert.equal(payload.count, 1);
  assert.equal(payload.verifyCommand, 'node test/calc.test.js');
  assert.match(payload.tasks[0].prompt, /Implement sub\(a, b\) helper/);
  assert.deepEqual(payload.tasks[0].hiddenTests.paths, ['test/calc.test.js']);
});

test('mcp server: tools/call prove_it_summarize_results returns PROVEN verdict, CIs, and cost/token deltas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-mcp-res-'));
  const resultsFile = path.join(dir, 'results.json');

  const records = [];
  for (let i = 1; i <= 5; i++) {
    records.push({
      task: 't1',
      arm: 'baseline',
      run: i,
      passed: false,
      costUsd: 0.12,
      inputTokens: 2000,
      outputTokens: 400,
      totalTokens: 2400,
      turns: 4,
      durationMs: 2500,
      linesChanged: 20,
      linesAdded: 15,
      linesRemoved: 5,
      filesChanged: 1,
      agentExit: 0,
      timedOut: false,
      error: null,
      verifyOutput: '',
      patch: '',
    });
    records.push({
      task: 't1',
      arm: 'smart-skill',
      run: i,
      passed: true,
      costUsd: 0.04,
      inputTokens: 800,
      outputTokens: 150,
      totalTokens: 950,
      turns: 2,
      durationMs: 1100,
      linesChanged: 4,
      linesAdded: 4,
      linesRemoved: 0,
      filesChanged: 1,
      agentExit: 0,
      timedOut: false,
      error: null,
      verifyOutput: '',
      patch: '',
    });
  }
  fs.writeFileSync(resultsFile, JSON.stringify(records, null, 2));

  const responses = runMcpStdio([
    {
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: { name: 'prove_it_summarize_results', arguments: { resultsPath: resultsFile } },
    },
  ]);

  assert.equal(responses.length, 1);
  const summary = JSON.parse(responses[0].result.content[0].text);
  assert.equal(summary.verdict, 'PROVEN');
  assert.equal(summary.compareTo, 'baseline');
  assert.equal(summary.arms.baseline.passRate, 0);
  assert.equal(summary.arms['smart-skill'].passRate, 1);
  assert.equal(summary.arms['smart-skill'].wilson95Ci.length, 2);
  assert.equal(summary.comparisons['smart-skill'].verdict, 'PROVEN');
  assert.equal(summary.comparisons['smart-skill'].costUsdDelta.outcome, 'better');
  assert.ok(summary.comparisons['smart-skill'].costUsdDelta.bootstrap95Ci[1] < 0);
  assert.equal(summary.comparisons['smart-skill'].tokensDelta.outcome, 'better');
});

test('wizard: piped stdin drives init --from-git, validate, and report workflows deterministically', () => {
  const repo = makeTempGitRepo();

  // Workflow 1: Auto-create benchmark from recent git commits
  const initRes = spawnSync(process.execPath, [BIN_PATH, 'wizard'], {
    cwd: repo,
    input: '1\n4\n\nacme/precision-skill/skills/precision\n',
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  assert.equal(initRes.status, 0, initRes.stderr || initRes.stdout);
  assert.match(initRes.stdout, /Created prove-it\.config\.json/);

  const cfgPath = path.join(repo, 'prove-it.config.json');
  assert.ok(fs.existsSync(cfgPath));
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(cfg.tasks.length, 1);
  assert.equal(cfg.tasks[0].verify, 'npm test');
  assert.deepEqual(cfg.arms.map((a) => a.name), ['baseline', 'precision']);
  assert.match(fs.readFileSync(path.join(repo, '.gitignore'), 'utf8'), /\.prove-it\//);

  // Workflow 3: Validate existing prove-it.config.json
  const valRes = spawnSync(process.execPath, [BIN_PATH, 'wizard'], {
    cwd: repo,
    input: '3\n\n',
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  assert.equal(valRes.status, 0, valRes.stderr || valRes.stdout);
  assert.match(valRes.stdout, /prove-it\.config\.json is valid/);

  // Workflow 4: Regenerate HTML report & SVG badge from saved results
  const savedDir = path.join(repo, '.prove-it', '2026-12-26_03-00-00');
  fs.mkdirSync(savedDir, { recursive: true });
  const normalizedCfg = proveItApi.loadConfig(cfgPath);
  fs.writeFileSync(path.join(savedDir, 'config.json'), JSON.stringify(normalizedCfg, null, 2));
  const jsonlRows = [1, 2, 3].flatMap((run) => [
    {
      task: normalizedCfg.tasks[0].id,
      arm: 'baseline',
      run,
      passed: false,
      costUsd: 0.09,
      inputTokens: 1500,
      outputTokens: 300,
      totalTokens: 1800,
      turns: 3,
      durationMs: 900,
      linesChanged: 12,
      linesAdded: 10,
      linesRemoved: 2,
      filesChanged: 1,
      agentExit: 0,
      timedOut: false,
      error: null,
      verifyOutput: '',
      patch: '',
    },
    {
      task: normalizedCfg.tasks[0].id,
      arm: 'precision',
      run,
      passed: true,
      costUsd: 0.03,
      inputTokens: 600,
      outputTokens: 120,
      totalTokens: 720,
      turns: 2,
      durationMs: 700,
      linesChanged: 3,
      linesAdded: 3,
      linesRemoved: 0,
      filesChanged: 1,
      agentExit: 0,
      timedOut: false,
      error: null,
      verifyOutput: '',
      patch: '',
    },
  ]);
  fs.writeFileSync(
    path.join(savedDir, 'results.jsonl'),
    jsonlRows.map((r) => JSON.stringify(r)).join('\n') + '\n',
  );

  const repRes = spawnSync(process.execPath, [BIN_PATH, 'wizard'], {
    cwd: repo,
    input: '4\n\n',
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  assert.equal(repRes.status, 0, repRes.stderr || repRes.stdout);
  assert.ok(fs.existsSync(path.join(savedDir, 'report.html')));
  assert.ok(fs.existsSync(path.join(savedDir, 'badge-precision.svg')));
});

test('cli: non-TTY 0-args prints help without entering wizard, validate works, and exports match v0.1.2', async () => {
  const zeroArgRes = spawnSync(process.execPath, [BIN_PATH], {
    cwd: REPO_ROOT,
    input: '',
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000,
  });
  assert.equal(zeroArgRes.status, 0);
  assert.match(zeroArgRes.stdout, /Usage/);
  assert.ok(!zeroArgRes.stdout.includes('Choose an action [1-4]'));

  const pyRepo = makeTempGitRepo({ withPyproject: true });
  assert.equal(proveItApi.detectTestCommand(pyRepo), 'pytest');

  const log = console.log;
  const err = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    assert.equal(
      await main(['validate', '-c', path.join(REPO_ROOT, 'examples', 'demo', 'prove-it.config.json')]),
      0,
    );
    assert.equal(await main(['validate', '-c', path.join(pyRepo, 'missing.json')]), 1);
  } finally {
    console.log = log;
    console.error = err;
  }

  assert.equal(typeof proveItApi.runWizard, 'function');
  assert.equal(typeof proveItApi.startMcpServer, 'function');
  assert.equal(typeof proveItApi.handleMcpMessage, 'function');
  assert.equal(Array.isArray(proveItApi.MCP_TOOLS), true);

  const serverJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'server.json'), 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkgJson.version, '0.1.2');
  assert.equal(pkgJson.dependencies, undefined, 'must keep 0 runtime npm dependencies');
  assert.equal(serverJson.version, '0.1.2');
  assert.equal(serverJson.packages[0].version, '0.1.2');
});
