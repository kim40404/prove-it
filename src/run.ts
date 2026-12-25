import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, type ExperimentAnalysis, type RunRecord } from './analyze.js';
import type { ArmConfig, ProveItConfig, TaskSpec } from './config.js';
import { writeReports, type ExperimentMeta } from './report.js';
import { runAgent } from './runners.js';
import { run, ensureDir, timestamp, log, rmrf } from './util.js';
import {
  createWorkspace,
  diffStats,
  restoreHiddenTests,
  defaultCacheDir,
  type WorkspaceHandle,
} from './workspace.js';

export interface ExperimentCell {
  task: TaskSpec;
  arm: ArmConfig;
  runIndex: number;
}

export interface RunOneCellParams extends ExperimentCell {
  cfg: ProveItConfig;
  root: string;
  keep?: boolean;
  skillCache?: string;
}

export interface RunExperimentOptions {
  outDir?: string;
  keep?: boolean;
  onResult?: (record: RunRecord) => void;
}

export interface ExperimentRunOutput {
  outDir: string;
  results: RunRecord[];
  analysis: ExperimentAnalysis;
  meta: ExperimentMeta;
  md: string;
}

/** Interleave cells (run-major, then task, then arm) so arms see the same conditions over time. */
export function planCells(cfg: Pick<ProveItConfig, 'runsPerArm' | 'tasks' | 'arms'>): ExperimentCell[] {
  const cells: ExperimentCell[] = [];
  for (let i = 1; i <= cfg.runsPerArm; i++) {
    for (const task of cfg.tasks) {
      for (const arm of cfg.arms) cells.push({ task, arm, runIndex: i });
    }
  }
  return cells;
}

export async function runOneCell({
  cfg,
  task,
  arm,
  runIndex,
  root,
  keep,
  skillCache,
}: RunOneCellParams): Promise<RunRecord> {
  const rec: RunRecord = {
    task: task.id,
    arm: arm.name,
    run: runIndex,
    passed: false,
    costUsd: null,
    inputTokens: null,
    outputTokens: null,
    totalTokens: null,
    turns: null,
    durationMs: null,
    linesChanged: null,
    linesAdded: null,
    linesRemoved: null,
    filesChanged: null,
    agentExit: null,
    timedOut: false,
    error: null,
    verifyOutput: '',
    patch: '',
  };
  let ws: WorkspaceHandle | undefined;
  try {
    ws = await createWorkspace({ cfg, task, arm, runIndex, root, skillCache });
    const agent = await runAgent({ cfg, task, dir: ws.dir });
    Object.assign(rec, {
      costUsd: agent.costUsd,
      inputTokens: agent.inputTokens,
      outputTokens: agent.outputTokens,
      totalTokens:
        agent.inputTokens != null || agent.outputTokens != null
          ? (agent.inputTokens || 0) + (agent.outputTokens || 0)
          : null,
      turns: agent.turns,
      durationMs: agent.durationMs,
      agentExit: agent.exitCode,
      timedOut: agent.timedOut,
    });
    if (!agent.ok || agent.agentError) {
      rec.agentFailed = true;
      rec.error = `agent exited ${agent.exitCode}${agent.timedOut ? ' (timeout)' : ''}\n${(agent.stderr || '').trim()}\n${(agent.output || '').trim()}`
        .trim()
        .slice(0, 4000);
    }

    const d = await diffStats(ws.dir, ws.setupSha);
    Object.assign(rec, {
      linesChanged: d.changed,
      linesAdded: d.added,
      linesRemoved: d.removed,
      filesChanged: d.files,
      patch: d.patch.slice(0, 50000),
    });

    if (task.hiddenTests) await restoreHiddenTests(cfg, ws.dir, task.hiddenTests);
    const v = await run(task.verify, {
      cwd: ws.dir,
      timeoutMs: (task.verifyTimeoutSec || cfg.verifyTimeoutSec) * 1000,
    });
    // A crashed or timed-out agent never counts as a pass, even if the untouched code happens to verify.
    rec.passed = v.code === 0 && !v.timedOut && !rec.agentFailed;
    rec.verifyOutput = (v.stdout + '\n' + v.stderr).trim().slice(-3000);
  } catch (e: unknown) {
    rec.error = e instanceof Error ? e.message : String(e);
  } finally {
    if (ws && !keep) await ws.cleanup();
    else if (ws) rec.workspace = ws.dir;
  }
  return rec;
}

async function pool<T, R>(
  items: readonly T[],
  n: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, () => worker()));
  return out;
}

export async function runExperiment(
  cfg: ProveItConfig,
  { outDir, keep = false, onResult }: RunExperimentOptions = {},
): Promise<ExperimentRunOutput> {
  const id = timestamp();
  const resolvedOutDir = outDir || path.join(cfg.repo, '.prove-it', id);
  ensureDir(resolvedOutDir);
  const root = path.join(os.tmpdir(), 'prove-it', id);
  ensureDir(root);
  const skillCache = cfg.skillCache || defaultCacheDir();
  const cells = planCells(cfg);
  const meta: ExperimentMeta = {
    agent: cfg.agent,
    model: cfg.model,
    tasks: cfg.tasks.length,
    runsPerArm: cfg.runsPerArm,
    arms: cfg.arms.map((a) => ({ name: a.name, type: a.type, source: a.source || a.path || null })),
    date: new Date().toISOString(),
    version: 1,
  };
  fs.writeFileSync(path.join(resolvedOutDir, 'config.json'), JSON.stringify(cfg, null, 2));
  const jsonl = path.join(resolvedOutDir, 'results.jsonl');
  fs.writeFileSync(jsonl, '');

  log(
    `prove-it: ${cells.length} runs (${cfg.tasks.length} tasks × ${cfg.arms.length} arms × ${cfg.runsPerArm}) with ${cfg.agent}, parallel=${cfg.parallel}`,
  );
  let done = 0;
  const state: { aborted: string | null } = { aborted: null };
  const rawResults = await pool(cells, cfg.parallel, async (cell) => {
    if (state.aborted) return null;
    const rec = await runOneCell({ cfg, ...cell, root, keep, skillCache });
    fs.appendFileSync(jsonl, JSON.stringify(rec) + '\n');
    done++;
    const status = rec.passed ? 'PASS' : rec.agentFailed || (rec.error && rec.agentExit == null) ? 'ERR ' : 'FAIL';
    log(
      `  [${String(done).padStart(String(cells.length).length)}/${cells.length}] ${status} ${cell.task.id} · ${cell.arm.name} · run ${cell.runIndex}` +
        `${rec.costUsd != null ? ` · $${rec.costUsd.toFixed(3)}` : ''}${rec.linesChanged != null ? ` · ${rec.linesChanged} lines` : ''}` +
        `${rec.error && !rec.passed ? `\n      ${rec.error.split('\n')[0]}` : ''}`,
    );
    onResult?.(rec);
    // Fail fast when the agent itself is broken (not logged in, wrong binary, no credits...).
    if (done >= Math.min(3, cells.length) && !state.aborted) {
      const sofar = fs
        .readFileSync(jsonl, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as RunRecord);
      if (sofar.every((r) => r.agentFailed || (r.error && r.agentExit == null))) {
        state.aborted = sofar[0].error || 'unknown error';
      }
    }
    return rec;
  });
  if (!keep) rmrf(root);
  if (state.aborted) {
    throw new Error(
      `Stopped early: the first runs all failed before or inside the agent, so the agent setup is broken.\n` +
        `Fix it, then re-run. First error:\n${state.aborted}\n(Partial results: ${jsonl})`,
    );
  }

  const results = rawResults.filter((r): r is RunRecord => r !== null);
  const analysis = analyze(results, cfg);
  const { md } = writeReports(resolvedOutDir, analysis, meta, results);
  return { outDir: resolvedOutDir, results, analysis, meta, md };
}

export function loadResults(dir: string): RunRecord[] {
  const file = path.join(dir, 'results.jsonl');
  if (!fs.existsSync(file)) throw new Error(`No results.jsonl in ${dir}`);
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as RunRecord);
}
