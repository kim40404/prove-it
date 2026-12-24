import fs from 'node:fs';
import path from 'node:path';
import { run } from './util.js';

/**
 * Every runner returns:
 * { ok, exitCode, timedOut, durationMs, costUsd|null, inputTokens|null, outputTokens|null, turns|null, output, error }
 */
export async function runAgent({ cfg, task, dir }) {
  const timeoutMs = (task.timeoutSec || cfg.timeoutSec) * 1000;
  const prompt = task.prompt;
  switch (cfg.agent) {
    case 'claude': return runClaude({ cfg, prompt, dir, timeoutMs });
    case 'codex': return runCodex({ cfg, prompt, dir, timeoutMs });
    case 'command': return runCommand({ cfg, task, prompt, dir, timeoutMs });
    default: throw new Error(`Unknown agent ${cfg.agent}`);
  }
}

// The prompt goes in on stdin, so no argument ever needs shell quoting (Windows .cmd shims need a shell).
export function claudeArgs(cfg) {
  const args = ['-p', '--output-format', 'json', '--dangerously-skip-permissions'];
  // Do not load ~/.claude settings and skills, so only the arm under test is active.
  if (cfg.isolateUserConfig !== false) args.push('--setting-sources', 'project,local');
  if (cfg.model) args.push('--model', cfg.model);
  return [...args, ...(cfg.extraArgs || [])];
}

async function runClaude({ cfg, prompt, dir, timeoutMs }) {
  const bin = cfg.claudeBin || process.env.PROVE_IT_CLAUDE_BIN || 'claude';
  const r = await run(bin, { cwd: dir, args: claudeArgs(cfg), input: prompt, timeoutMs, shell: process.platform === 'win32' });
  return { ...parseClaudeJson(r.stdout), ...base(r) };
}

/** Parse `claude -p --output-format json` output (a single JSON object, or a JSON array of messages). */
export function parseClaudeJson(stdout) {
  const empty = { costUsd: null, inputTokens: null, outputTokens: null, turns: null, output: stdout.slice(-4000), agentError: false };
  let data;
  try { data = JSON.parse(stdout.trim()); } catch {
    const last = stdout.trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
    try { data = last ? JSON.parse(last) : null; } catch { data = null; }
  }
  if (Array.isArray(data)) data = data.reverse().find((m) => m && m.type === 'result') || null;
  if (!data || typeof data !== 'object') return empty;
  const u = data.usage || {};
  const input = sum(u.input_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens);
  return {
    costUsd: num(data.total_cost_usd ?? data.cost_usd),
    inputTokens: input,
    outputTokens: num(u.output_tokens),
    turns: num(data.num_turns),
    output: String(data.result ?? '').slice(-4000),
    agentError: Boolean(data.is_error),
  };
}

async function runCodex({ cfg, prompt, dir, timeoutMs }) {
  const bin = cfg.codexBin || process.env.PROVE_IT_CODEX_BIN || 'codex';
  const args = ['exec', '--json', '--sandbox', 'workspace-write', '--skip-git-repo-check'];
  if (cfg.model) args.push('--model', cfg.model);
  args.push(...(cfg.extraArgs || []), '-'); // "-" = read the prompt from stdin
  const r = await run(bin, { cwd: dir, args, input: prompt, timeoutMs, shell: process.platform === 'win32' });
  return { ...parseCodexJsonl(r.stdout), ...base(r) };
}

/** Sum token usage from `codex exec --json` JSONL events. Codex does not report cost. */
export function parseCodexJsonl(stdout) {
  let input = null, output = null, turns = 0, lastMsg = '';
  for (const line of stdout.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    let ev; try { ev = JSON.parse(t); } catch { continue; }
    const u = ev.usage || ev.msg?.info?.total_token_usage || ev.payload?.usage;
    if (ev.type === 'turn.completed' || ev.type === 'token_count' || ev.msg?.type === 'token_count') {
      if (u) {
        input = (input || 0) + (num(u.input_tokens) || 0);
        output = (output || 0) + (num(u.output_tokens) || 0);
      }
      if (ev.type === 'turn.completed') turns++;
    }
    const text = ev.item?.text || ev.msg?.message;
    if (text && (ev.item?.type === 'agent_message' || ev.msg?.type === 'agent_message')) lastMsg = text;
  }
  return { costUsd: null, inputTokens: input, outputTokens: output, turns: turns || null, output: lastMsg.slice(-4000), agentError: false };
}

/**
 * Any agent: a shell template. Placeholders: {prompt_file}, {workdir}, {config_dir}. The prompt is also in
 * $PROVE_IT_PROMPT and $PROVE_IT_PROMPT_FILE. If the command's last stdout line is JSON with
 * cost_usd / input_tokens / output_tokens, those are recorded.
 */
async function runCommand({ cfg, task, prompt, dir, timeoutMs }) {
  const promptFile = path.join(dir, '.prove-it-prompt.txt');
  fs.writeFileSync(promptFile, prompt);
  const cmd = cfg.agentCommand
    .replaceAll('{prompt_file}', quote(promptFile))
    .replaceAll('{workdir}', quote(dir))
    .replaceAll('{config_dir}', quote(cfg.configDir || process.cwd()));
  const r = await run(cmd, {
    cwd: dir,
    timeoutMs,
    env: { PROVE_IT_PROMPT: prompt, PROVE_IT_PROMPT_FILE: promptFile, PROVE_IT_TASK_ID: task.id, PROVE_IT_WORKDIR: dir },
  });
  try { fs.unlinkSync(promptFile); } catch { /* ignore */ }
  return { ...parseCommandStdout(r.stdout), ...base(r) };
}

export function parseCommandStdout(stdout) {
  const last = stdout.trim().split('\n').pop() || '';
  let m = {};
  if (last.trim().startsWith('{')) { try { m = JSON.parse(last); } catch { m = {}; } }
  return {
    costUsd: num(m.cost_usd),
    inputTokens: num(m.input_tokens),
    outputTokens: num(m.output_tokens),
    turns: num(m.turns),
    output: stdout.slice(-4000),
    agentError: false,
  };
}

function base(r) {
  return {
    exitCode: r.code,
    timedOut: r.timedOut,
    durationMs: r.durationMs,
    stderr: r.stderr.slice(-4000),
    ok: r.code === 0 && !r.timedOut,
  };
}

function quote(s) {
  return process.platform === 'win32' ? `"${s}"` : `'${s.replaceAll("'", "'\\''")}'`;
}
function num(v) { const n = Number(v); return v == null || Number.isNaN(n) ? null : n; }
function sum(...vals) {
  const ns = vals.map(num).filter((v) => v != null);
  return ns.length ? ns.reduce((a, b) => a + b, 0) : null;
}
