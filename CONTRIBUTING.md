# Contributing to `prove-it`

Thank you for helping make coding-agent evaluation rigorous, reproducible, and honest. `prove-it` exists to turn subjective prompt/skill claims into controlled experiments backed by clean worktree isolation and calibrated confidence intervals.

---

## Development Setup

### Prerequisites

- **Node.js** `>= 18.17` (tested on Node 18, 20, and 22 across Linux, macOS, and Windows)
- **Git** `>= 2.20` (`git worktree` support required)
- **Python** `>= 3.9` *(optional — used to test `python/prove_it_adapter.py`)*

### Quick Commands

```bash
git clone https://github.com/kim40404/prove-it.git
cd prove-it
npm install          # Installs devDependencies only (typescript + @types/node)
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run build        # Compiles src/*.ts -> dist/*.js + .d.ts + source maps
npm test             # Builds & runs unit + git-worktree E2E + Python adapter tests
npm run demo         # Runs the 16-cell offline simulated experiment (no API keys)
```

> **Clean-up tip:** Running `npm run demo` writes artifacts to `examples/demo/.prove-it/demo` (ignored by git, but remove `examples/demo/.prove-it` before packaging).

---

## Codebase Architecture

`prove-it` ships **zero runtime npm dependencies** (`dependencies` in `package.json` must remain empty). Every core feature uses Node's built-in modules (`node:child_process`, `node:fs`, `node:os`, `node:path`, `node:test`) and Git CLI primitives.

| Path | Responsibility |
|---|---|
| `bin/prove-it.js` | Thin executable shim invoking `dist/cli.js` |
| `src/cli.ts` | Argument parser and CLI command router (`init`, `plan`, `run`, `report`) |
| `src/config.ts` | Config normalization, path resolution, defaults, and multi-error validation (mirrored by `schema.json`) |
| `src/tasks.ts` | `--from-git` SWE-bench-style commit miner (filters commits touching both source and test files, extracts parent `base` and `hiddenTests`) |
| `src/workspace.ts` | Mutex-locked `git worktree` / directory-copy isolation, baseline instruction stripping (`STRIP`), GitHub/local skill installation, `node_modules` linking, pre-agent `setupSha` commit, pure agent `diffStats`, and held-out `restoreHiddenTests` |
| `src/runners.ts` | Headless agent drivers (`claude`, `codex`, `command`), stdin prompt piping, process-tree timeouts, and JSON/JSONL usage parsers |
| `src/run.ts` | Interleaved cell scheduler (`run -> task -> arm`), bounded concurrency worker pool, fail-fast broken-agent circuit breaker, and `results.jsonl` streaming |
| `src/stats.ts` | Seeded `mulberry32` PRNG, 95% percentile `bootstrapDiff`, 95% `wilson` score intervals, and `MIN_N = 3` `judge` |
| `src/analyze.ts` | Per-arm metric aggregation, practical-significance floor (`500ms` on `durationMs`), 5-state `verdict` classifier, and human `headline` formatter |
| `src/report.ts` | Self-contained `report.html`, GFM `report.md`, `summary.json`, and Shields-style `badge-<arm>.svg` |
| `src/index.ts` | Public programmatic TypeScript API barrel exports |
| `python/prove_it_adapter.py` | Zero-dependency Python 3.9+ callable agent wrapper, stdout JSON telemetry emitter, `pytest` config generator, and `results.jsonl` statistical inspector |
| `scripts/prove-ci-gate.sh` | Portable Bash CI non-regression gate evaluating `summary.json` verdicts |

---

## Adding a New Agent Runner (e.g., Cursor CLI, Gemini CLI)

You can benchmark any CLI agent immediately via `"agent": "command"`, `"agentCommand": "..."` (or `python/prove_it_adapter.py`). To promote an agent CLI to a first-class built-in runner alongside `claude` and `codex`:

1. **Extend Config & JSON Schema (`src/config.ts` + `schema.json`)**
   - Add the new identifier to `AgentKind` (e.g., `'claude' | 'codex' | 'gemini' | 'command'`).
   - Update runtime validation in `normalizeConfig()` and the `"agent"` `"enum"` in `schema.json`.
   - Support an optional binary override field (e.g., `geminiBin` / `PROVE_IT_GEMINI_BIN`) so tests and custom installs never depend on global `PATH` order.
2. **Implement the Driver & Parser (`src/runners.ts`)**
   - **Pipe prompts over `stdin`**, never as positional shell strings, to prevent quoting bugs or OS argv length limits on multi-kilobyte commit prompts.
   - **Use `shell: process.platform === 'win32'`** when invoking npm-installed CLIs so Windows `.cmd` shims resolve cleanly.
   - **Isolate user-level configuration** whenever the CLI offers a flag (equivalent to Claude's `--setting-sources project,local`) so global `~/.config` instructions do not leak into the `baseline` arm. Also add any workspace instruction filenames the agent auto-discovers (e.g., `GEMINI.md`, `.cursor/rules`) to `STRIP` in `src/workspace.ts` if not already listed.
   - **Export a pure parser function** (e.g., `parseGeminiJson(stdout: string): ParsedAgentMetrics`) returning `{ costUsd, inputTokens, outputTokens, turns, output, agentError }`. Sum cached + uncached input tokens where reported, and degrade gracefully to `null` (never `0` or `NaN`) when a metric is unavailable or stdout is malformed.
3. **Add Unit Tests (`test/parse.test.js`)**
   - Test normal output, multi-turn token summation, cache token accounting, error flags, and malformed/non-JSON output.

---

## Statistical Invariance & Benchmark Hygiene Rules

Any change touching `src/workspace.ts`, `src/run.ts`, `src/stats.ts`, or `src/analyze.ts` **must preserve these invariants**:

1. **Deterministic Reproducibility:** All bootstrap resampling must go through `mulberry32` with deterministic seeds (`1000 + armIdx * 31 + metricIdx`). Re-running `prove-it report <dir>` on identical `results.jsonl` must produce byte-for-byte identical intervals and verdicts.
2. **Sample-Size Floor (`MIN_N = 3`):** Never report `'better'` or `'worse'` when either arm has fewer than 3 valid numeric observations. Small runs must resolve to `'unknown'` / `'INCONCLUSIVE'`.
3. **Strict Zero-Exclusion on 95% CIs:** An effect is statistically significant only when the entire `[lo, hi]` interval lies strictly below `0` or strictly above `0`. Never round a near-miss interval into `PROVEN`.
4. **Pre-Agent Setup Commit (`setupSha`):** Baseline stripping, arm file installation (`CLAUDE.md`, `SKILL.md`, `.mcp.json`), and `cfg.setup` must be committed to the temporary worktree *before* launching the agent. `diffStats` measures strictly `git diff --cached setupSha` so a 500-line `SKILL.md` never inflates `linesChanged`.
5. **Held-Out Test Isolation (`hiddenTests`):** Held-out test files from `--from-git` commits must never exist in the worktree while the agent is running, and must be restored *after* `diffStats()` and *before* `task.verify`.
6. **Crash / Timeout Non-Pass Invariant:** If the agent process exits non-zero, reports `agentError`, or hits `timeoutSec`, `rec.passed` must be `false` even if the unmodified workspace happens to pass `task.verify`.

---

## Pull Request Checklist

- [ ] Zero runtime npm dependencies preserved (`package.json` has only `devDependencies`).
- [ ] `schema.json` updated if any `prove-it.config.json` field was added or changed.
- [ ] `npm run typecheck` passes with zero errors (`strict: true`).
- [ ] `npm test` passes across unit, git-worktree E2E, and Python adapter tests.
- [ ] `python python/prove_it_adapter.py --self-test` passes if `python/` or runner telemetry changed.
- [ ] Shell scripts under `scripts/` retain LF (`\n`) line endings and POSIX/Bash portability.
