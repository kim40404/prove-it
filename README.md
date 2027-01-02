<div align="center">

# prove-it

**Does that viral agent skill, `CLAUDE.md`, or MCP config actually help on *your* repository? Prove it.**

Statistical A/B benchmarking harness for coding-agent instructions, skills, rules, and MCP configurations — isolated in ephemeral git worktrees, verified against held-out tests from your real commit history, and scored with seeded 95% confidence intervals.

[![CI](https://github.com/kim40404/prove-it/actions/workflows/ci.yml/badge.svg)](https://github.com/kim40404/prove-it/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/kim40404/prove-it/badge)](https://scorecard.dev/viewer/?uri=github.com/kim40404/prove-it)
[![npm version](https://img.shields.io/npm/v/prove-it-cli?color=cb3837&logo=npm)](https://www.npmjs.com/package/prove-it-cli)
[![prove-it MCP server](https://glama.ai/mcp/servers/kim40404/prove-it/badges/score.svg)](https://glama.ai/mcp/servers/kim40404/prove-it)
[![Listed in ToolIndex](https://toolindex.org/badges/prove-it.svg)](https://toolindex.org/tools/prove-it/)
[![Live Showcase](https://img.shields.io/badge/live%20demo-vercel-000000?logo=vercel)](https://kimsang-agent-suite.vercel.app/#prove-it)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Runtime Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-16a34a)
![Node](https://img.shields.io/badge/node-%E2%89%A518.17-339933?logo=node.js&logoColor=white)
![Tests](https://img.shields.io/badge/tests-54%20passing-16a34a)
[![License: MIT](https://img.shields.io/badge/license-MIT-2563eb)](./LICENSE)

**[📊 Interactive Statistical Workbench](https://kimsang-agent-suite.vercel.app/#prove-it)** · **[🔌 1-Click Zero-Install HTTP MCP](https://kimsang-agent-suite.vercel.app/#mcp-quickstart)** · **[🧪 2,400-Trial Empirical Study](https://github.com/kim40404/claude-skills-security-audit)** · **[📦 Enterprise CI Pack ($19)](https://ko-fi.com/s/82815aa626)** · **[🚀 48h Engineering Sprints](https://kimsang-agent-suite.vercel.app/#pro-checkout)**

```bash
npx prove-it-cli init --from-git 5 --verify "npm test" --skill DietrichGebert/ponytail/skills/ponytail
npx prove-it-cli run --runs 5 --parallel 2
```

</div>

<p align="center">
  <a href="https://kimsang-agent-suite.vercel.app/#prove-it">
    <img src="./docs/media/prove-it-motion.gif" alt="prove-it — Architectural Launch Walkthrough" width="100%" />
  </a>
  <br/>
  <sub>🔊 <strong>Watch 1080p HD Launch Film with Voiceover &amp; Sound Effects:</strong> <a href="https://kimsang-agent-suite.vercel.app/#prove-it">Play in Browser (Live Showcase)</a> · <a href="./docs/media/prove-it-motion.mp4">Download MP4</a></sub>
</p>

---

## In Plain English — What Problem Does This Solve?

### The Real Problem

Developers constantly drop trending `CLAUDE.md` files, Cursor rules, MCP servers, or agent skills into their repos because a post claimed *"50% fewer tokens"* or *"10x cleaner code."* In practice, unverified instructions frequently bloat every prompt, confuse the agent on *your* specific architecture, or silently break tasks — and trying one prompt by hand proves nothing because AI outputs change on every run.

### How `prove-it` Solves It

`prove-it` runs a clean, blind A/B test using **real bugfixes and features mined straight from your own git history**:

1. Spins up disposable git copies of your repo (your current branch and uncommitted files are never touched).
2. Runs your coding agent multiple times **without** the instruction (`baseline`) vs. **with** the new skill or `CLAUDE.md`.
3. Grades every attempt against held-out tests the agent was not allowed to see or edit, then filters out random LLM luck.

### What You Get in One Command

A clear, honest engineering verdict — **`PROVEN`** (keep it), **`MIXED`** (trade-offs), **`INCONCLUSIVE`** (needs more runs), **`WORSE`** (wastes tokens/time), or **`HURTS`** (breaks code) — complete with pass rates, exact dollar and token spend, lines-of-code diffs, an interactive `report.html`, a PR-ready `report.md`, and a shareable SVG badge.

---

## Zero-Code Quickstart (For Prompt Engineers, Vibe Coders & Beginners)

You do **not** need to hand-write JSON or memorize CLI flags to test whether a `CLAUDE.md`, Cursor rule, or skill actually improves your agent:

### 1. Copy-Paste 1 Prompt

Paste this directly into **Claude Code**, **Cursor**, or **Codex** inside your project:

> *"Use `npx -y prove-it-cli` to benchmark our `CLAUDE.md` (or skill `<owner/repo/path>`) against a clean baseline on the last 5 real bugfix/feature commits in this repo. Show me the execution plan before spending credits, run the A/B experiment in isolated git worktrees, and report the 95% confidence verdict (`PROVEN`, `MIXED`, `INCONCLUSIVE`, `WORSE`, or `HURTS`) with pass-rate and token/cost deltas."*

### 2. 1-Line Chat Plugin (MCP Server)

Connect `prove-it`'s built-in zero-dependency stdio MCP server so your coding agent can extract SWE-bench tasks from git history, validate benchmark configs, and compute Wilson/bootstrap 95% confidence verdicts right inside chat:

```bash
claude mcp add prove-it -- npx -y prove-it-cli mcp
```

Or add to **Claude Desktop** (`claude_desktop_config.json`) / **Cursor** (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "prove-it": {
      "command": "npx",
      "args": ["-y", "prove-it-cli", "mcp"]
    }
  }
}
```

Exposes `prove_it_validate_config`, `prove_it_extract_git_tasks`, and `prove_it_summarize_results`.

### 3. Interactive Guided Wizard

Run the step-by-step terminal menu — auto-detects `npm test` or `pytest`, mines recent commits, runs experiments, validates configs, and regenerates HTML reports & SVG badges:

```bash
npx prove-it-cli wizard
# (or simply run `npx prove-it-cli` in any interactive terminal)
```

### 4. 3-Line GitHub Action

Validate `prove-it.config.json` or regenerate statistical HTML reports & SVG badges on every pull request:

```yaml
- name: Validate prove-it benchmark config
  uses: kim40404/prove-it@v0.1.3
  with:
    command: validate
```

---

## Table of Contents

- [In Plain English — What Problem Does This Solve?](#in-plain-english--what-problem-does-this-solve)
- [Zero-Code Quickstart (For Prompt Engineers, Vibe Coders & Beginners)](#zero-code-quickstart-for-prompt-engineers-vibe-coders--beginners)
- [Why `prove-it` Exists](#why-prove-it-exists)
- [Before vs. After](#before-vs-after)
- [Sample Output & Artifacts](#sample-output--artifacts)
- [Quick Start](#quick-start)
- [System Architecture](#system-architecture)
- [Statistical Methodology](#statistical-methodology)
- [SWE-bench-Style Git History Task Extraction (`--from-git`)](#swe-bench-style-git-history-task-extraction---from-git)
- [Configuration & JSON Schema Reference](#configuration--json-schema-reference)
- [Full CLI Reference](#full-cli-reference)
- [Programmatic TypeScript API](#programmatic-typescript-api)
- [Python Agent Adapter & JSONL Inspector](#python-agent-adapter--jsonl-inspector)
- [CI/CD Skill Regression Gate Recipe](#cicd-skill-regression-gate-recipe)
- [Experimental Design Best Practices](#experimental-design-best-practices)
- [In-Agent Skill Usage](#in-agent-skill-usage)
- [Development](#development)
- [Roadmap](#roadmap)
- [License](#license)

---

## Why `prove-it` Exists

Every week a new agent skill or `CLAUDE.md` template promises *"−50% token spend"* or *"staff-engineer code quality"*. Almost none of those claims are evaluated on a repository shaped like yours — with your existing `CLAUDE.md`, test harness, module boundaries, and build tooling already in place. Worse, public agent benchmarks routinely suffer from leaked user-level `~/.claude` configs, single-run LLM variance, or agents modifying the very test suite used to grade them.

`prove-it` turns subjective prompt tuning into a controlled experiment on your own codebase, answering one concrete engineering question with reproducible numbers:

> **With this skill or instruction set installed, does my coding agent pass more of my real tasks, at lower cost, with smaller diffs — beyond 95% confidence bounds?**

---

## Before vs. After

| Dimension | Vibes-Driven Skill Adoption (Before) | Evidence-Driven Engineering with `prove-it` (After) |
|---|---|---|
| **Sample size & variance** | Single anecdote run (*"it one-shotted my prompt!"*) confounded by temperature and API jitter | Multi-run **interleaved execution** (`run -> task -> arm`) so every arm faces identical temporal conditions |
| **Environment hygiene** | Global `~/.claude` skills, local `CLAUDE.md`, and `.cursor/rules` silently leak into the "baseline" | Ephemeral `git worktree` per cell; strips `CLAUDE.md`, `AGENTS.md`, `.claude/skills`, `.cursor/rules`, and passes `--setting-sources project,local` |
| **Diff & cost accounting** | Skill installation files pollute `git diff` line counts; token cache hits go unmeasured | Setup state is committed *before* agent launch (`setupSha`); diff metrics measure strictly agent-authored changes, and token parsers sum input + cache creation + cache read |
| **Test integrity** | Agent sees and edits test assertions to make failing checks pass trivially | **Held-out hidden tests**: test changes from git history are withheld during agent execution and restored immediately prior to `verify` |
| **Decision rule** | Cherry-picked averages with no uncertainty quantification | **Seeded 95% percentile bootstrap CIs** for deltas, backed by a **shuffle test within tasks** that is corrected for checking several metrics, **Wilson score intervals** for pass rates, `MIN_N = 3` sample floor, and a deterministic 5-state verdict (`PROVEN` / `MIXED` / `INCONCLUSIVE` / `WORSE` / `HURTS`) |
| **Artifact portability** | Screenshots of terminal scrollback | Self-contained `report.html`, PR-ready `report.md`, machine-readable `summary.json` + `results.jsonl`, and shields-style `badge-<arm>.svg` |

---

## Sample Output & Artifacts

```text
minimal-diff vs baseline: PROVEN — −50% cost · −44% tokens · 8 runs

| Metric        | baseline        | minimal-diff     |
|---------------|-----------------|------------------|
| Pass rate     | 63% [31%–86%]   | 100% [68%–100%]  |
| Cost (USD)    | $0.082          | $0.041           |
| Tokens        | 18,563          | 10,399           |
| Lines changed | 15              | 3                |
| Agent time    | 0.1s            | 0.1s             |

Δ vs baseline (mean difference, 95% bootstrap CI):
| Pass rate     | +38 pts [+13, +75] ➖         |
| Cost (USD)    | −50% [−$0.041, −$0.041] ✅    |
| Tokens        | −44% [−8,169, −8,160] ✅      |
| Lines changed | −79% [−19, −4] ➖             |
| Agent time    | +3% [−0.0s, +0.0s] ➖         |
```

Every experiment writes an immutable artifact bundle to `.prove-it/<timestamp>/` (or `--out <dir>`):

- **`report.html`** — Self-contained interactive report (light/dark adaptive) with verdict cards, metric bar charts, 95% CI delta matrices, per-task breakdowns, and expandable unified diffs + verification logs for every run.
- **`report.md`** — GFM summary table ready to paste directly into pull requests, ADRs, or issue threads.
- **`badge-<arm>.svg`** — Dependency-free Shields-style SVG verdict badge for skill repositories and internal docs.
- **`summary.json`** — Normalized metadata, per-arm Wilson/mean/median/stdev statistics, and bootstrap comparison intervals.
- **`results.jsonl`** — Append-only stream of raw `RunRecord` entries (one JSON object per completed cell). Re-render reports anytime via `npx prove-it-cli report <dir>`.

Try the zero-cost offline demo locally (uses a deterministic simulated agent — no API keys or network calls):

```bash
git clone https://github.com/kim40404/prove-it.git
cd prove-it
npm install
npm run demo
```

---

## Quick Start

### 1. Generate SWE-bench-style tasks from your git history (recommended)

```bash
npx prove-it-cli init --from-git 5 --verify "npm test" --skill DietrichGebert/ponytail/skills/ponytail
```

`prove-it` scans your commit log for recent non-merge commits that modified **both implementation and test files**, sets each task's base to the commit's parent, derives the prompt from the commit message, and holds out the commit's test files until verification.

### 2. Preview the execution matrix and budget

```bash
npx prove-it-cli plan
```

Displays resolved repository paths, active arms, task IDs, parallelism, and total agent sessions (`tasks × arms × runsPerArm`) before spending a cent.

### 3. Run the experiment

```bash
npx prove-it-cli run --runs 5 --parallel 2
```

Your working tree is never touched; every cell executes in an isolated temporary worktree and cleans up automatically upon completion.

---

## System Architecture

### Experiment Engine Dataflow

```mermaid
flowchart TD
  subgraph Inputs["1. Experiment Definition"]
    GitHist["Git Commit History (--from-git N)"]
    CfgFile["prove-it.config.json + schema.json"]
    SkillSrc["Local Skill Folder or GitHub Repo"]
  end

  subgraph Orchestrator["2. Execution Engine (src/run.ts)"]
    Loader["Config Loader & Validator (src/config.ts)"]
    Extractor["SWE-bench Task Extractor (src/tasks.ts)"]
    Scheduler["Interleaved Cell Scheduler (run -> task -> arm)"]
    Pool["Bounded Concurrency Worker Pool + Fail-Fast Guard"]
  end

  subgraph Isolation["3. Per-Cell Sandbox (src/workspace.ts)"]
    WT["Ephemeral Git Worktree / Snapshot Isolator"]
    Strip["Baseline Stripper (CLAUDE.md, AGENTS.md, .claude/skills, .cursor/rules)"]
    ArmInst["Arm Installer (baseline | claude-md | skill | files) + Setup Commit"]
  end

  subgraph Execution["4. Agent & Held-Out Verification"]
    Runner["Headless Agent Runner: claude | codex | command (src/runners.ts)"]
    Diff["Pure Agent Diff Meter (git diff setupSha)"]
    Restore["Hidden-Test Restorer (git show ref:path) & Verify Shell"]
  end

  subgraph Analytics["5. Statistical Engine & Reporting"]
    Stats["Seeded Mulberry32 Bootstrap & Wilson Score Engine (src/stats.ts)"]
    Verdict["Verdict Classifier: PROVEN | MIXED | INCONCLUSIVE | WORSE | HURTS (src/analyze.ts)"]
    Reports["Artifact Renderer: report.html, report.md, badge-*.svg, summary.json, results.jsonl (src/report.ts)"]
  end

  GitHist --> Extractor --> CfgFile
  CfgFile --> Loader --> Scheduler --> Pool
  SkillSrc --> ArmInst
  Pool --> WT --> Strip --> ArmInst --> Runner --> Diff --> Restore
  Restore --> Stats --> Verdict --> Reports
```

### Single Interleaved Cell Lifecycle

Note how `prove-it` commits the stripped baseline + installed arm configuration (`setupSha`) *before* invoking the agent, guaranteeing that large `SKILL.md` or `CLAUDE.md` files never inflate the measured lines-changed diff.

```mermaid
sequenceDiagram
  autonumber
  participant Sched as Interleaved Scheduler
  participant WT as Workspace Isolator
  participant Git as Source Git Repo
  participant Agent as Headless Agent Runner
  participant Verify as Verifier & Metrics

  Sched->>WT: Dispatch cell (task, arm, runIndex)
  WT->>Git: git worktree add --detach <tempDir> <task.base> (mutex locked)
  WT->>WT: Link shared node_modules (junction on Windows / dir symlink on POSIX)
  WT->>WT: Strip existing CLAUDE.md, AGENTS.md, .claude/skills, .cursor/rules
  WT->>WT: Install target Arm (e.g. copy SKILL.md or custom CLAUDE.md)
  WT->>WT: git commit -m "prove-it arm <name>" -> record setupSha
  WT->>Agent: Pipe task.prompt via stdin (--setting-sources project,local)
  Agent-->>WT: Exit code, durationMs, JSON usage (costUsd, input/cache/output tokens, turns)
  WT->>Verify: git diff --cached --numstat setupSha (pure agent code delta)
  alt Task defines hiddenTests
    Verify->>Git: git show <hiddenTests.ref>:<testPath>
    Verify->>WT: Restore held-out test files into workspace
  end
  Verify->>WT: Execute task.verify command with verifyTimeoutSec
  WT-->>Sched: Emit RunRecord (passed = verifyExit0 && !timedOut && !agentFailed)
  WT->>Git: git worktree remove --force & git worktree prune
```

---

## Statistical Methodology

LLM coding agents exhibit high run-to-run variance. Reporting raw sample means without confidence bounds routinely misclassifies noise as signal. `prove-it` implements a dependency-free, deterministic statistical pipeline in [`src/stats.ts`](./src/stats.ts) and [`src/analyze.ts`](./src/analyze.ts):

### 1. Seeded 95% Percentile Bootstrap for Metric Deltas

For each candidate arm $B$ compared against reference arm $A$ (default: first arm, typically `baseline`) across metric $m \in \{\text{passed}, \text{costUsd}, \text{totalTokens}, \text{linesChanged}, \text{durationMs}\}$:

1. Within each task, draw $K = 4{,}000$ independent bootstrap resamples $A^*_k$ (size $n_A$) and $B^*_k$ (size $n_B$) with replacement using a seeded 32-bit `mulberry32` PRNG (`seed = 1000 + armIdx * 31 + metricIdx`).
2. Compute the resampled mean difference for each replicate:
   $$\Delta^*_k = \frac{1}{n_B}\sum_{x \in B^*_k} x - \frac{1}{n_A}\sum_{y \in A^*_k} y$$
3. Average $\Delta^*_k$ over the tasks, weighted by each task's number of runs, so that a mix of cheap and expensive tasks does not widen the interval. Each task's resampled deviations are scaled by $\sqrt{n/(n-1)}$. With a single task, or one run per task, all runs are resampled together without scaling.
4. Sort $\{\Delta^*_1, \dots, \Delta^*_K\}$ and extract the $1 - \alpha = 95\%$ percentile interval:
   $$\left[\text{lo}, \text{hi}\right] = \left[\Delta^*_{\lfloor (\alpha/2) K \rfloor},\; \Delta^*_{\lceil (1 - \alpha/2) K \rceil - 1}\right]$$
5. Report observed difference $\hat{\Delta} = \bar{B} - \bar{A}$ and relative delta $\hat{\Delta}_{\text{rel}} = (\bar{B} - \bar{A}) / |\bar{A}|$.

**Significance & Sample-Size Floor:**
- **`MIN_N = 3` guard:** When $\min(n_A, n_B) < 3$, `judge()` returns `'unknown'`. A bootstrap over 1–2 observations cannot support significance claims.
- **Strict zero-exclusion:** An outcome is labeled `'better'` or `'worse'` **only** when the entire 95% interval lies strictly on one side of zero ($\text{hi} < 0$ or $\text{lo} > 0$).
- **Shuffle test within tasks:** The interval alone is too narrow with few runs. So the arm labels are also shuffled $20{,}000$ times inside each task, to see how often chance gives a difference this large. The p values of the four efficiency metrics are Holm-adjusted, because checking four metrics gives four chances of a false alarm. Pass rate is tested on its own, so that real regressions are not hidden by that correction. An outcome is `'better'` or `'worse'` only when its p value is $\le 0.05$ as well.
- **Smallest useful plans:** 1 task × 5 runs, 2 tasks × 3 runs, 3 tasks × 2 runs, or 8 tasks × 1 run. Anything smaller cannot confirm a change in cost, tokens, code or time, however large, and `prove-it plan` warns about it.
- **Timing noise floor:** `durationMs` applies a `500ms` practical-significance threshold (`minAbsDiff: 500`) so sub-second OS process-spawning jitter never triggers false efficiency verdicts.

### 2. Wilson Score Intervals for Pass-Rate Proportions

Per-arm pass rates $p = s / n$ are reported alongside 95% **Wilson score intervals** ($z = 1.959964$):

$$\frac{p + \frac{z^2}{2n} \pm z\sqrt{\frac{p(1-p)}{n} + \frac{z^2}{4n^2}}}{1 + \frac{z^2}{n}}$$

Unlike symmetric Wald intervals ($p \pm z\sqrt{p(1-p)/n}$), Wilson intervals remain calibrated and bounded within $[0, 1]$ at small sample sizes and extreme proportions ($0\%$ or $100\%$ pass rates).

### 3. Deterministic Verdict Matrix

Each candidate arm receives one of five mutually exclusive `VerdictKind` classifications:

| Verdict | Decision Rule | Engineering Interpretation |
|---|---|---|
| **`PROVEN`** | `passed` is significantly **better**, **OR** `passed` is unchanged (`passes > 0`) with $\ge 1$ efficiency metric significantly **better** and **0** metrics significantly **worse** | Adopt: measurably improves task success or reduces cost/code/time at equal reliability |
| **`MIXED`** | `passed` is unchanged (`passes > 0`), $\ge 1$ efficiency metric is significantly **better**, and $\ge 1$ is significantly **worse** | Trade-off: inspect `report.html` (e.g., smaller diffs but higher token spend due to extra turns) |
| **`INCONCLUSIVE`** | No metric clears both the 95% CI and the shuffle test (or `< 3` runs per arm, or `0` passes without a significant drop vs. baseline) | Underpowered or neutral: increase `runsPerArm` or add representative tasks before deciding |
| **`WORSE`** | `passed` is unchanged (`passes > 0`), **0** metrics are significantly **better**, and $\ge 1$ efficiency metric is significantly **worse** | Reject: adds token/cost/latency overhead with no measurable correctness gain |
| **`HURTS`** | `passed` is significantly **worse** | Reject immediately: instruction actively degrades task completion on your codebase |

---

## SWE-bench-Style Git History Task Extraction (`--from-git`)

Writing realistic evaluation tasks by hand is tedious and prone to author bias. `prove-it init --from-git N` mines your repository's own commit graph ([`src/tasks.ts`](./src/tasks.ts)) to synthesize grounded regression tasks:

1. **Commit Filtering:** Scans up to the last 200 non-merge commits (`git log --no-merges`). Keeps commits that touch **at least one test file** (`test/`, `__tests__/`, `spec/`, `*.test.*`, `*.spec.*`, `*_test.go`, `*_test.py`, `test_*.py`) **and at least one non-doc/non-lock source file**.
2. **Time-Travel Base:** Sets `task.base` to `<commit>^` (the commit's parent), placing the agent at the exact codebase state before the feature or bugfix existed.
3. **Prompt Synthesis:** Constructs the task prompt from the commit's subject, body, and a hint listing the modified source paths while explicitly instructing the agent not to touch test files.
4. **Held-Out Test Restoration (`hiddenTests`):** Records `{ "ref": "<commit-sha>", "paths": ["test/..."] }`. During the run, the agent only sees the parent commit's pre-existing tests. After the agent exits — and *after* diff statistics are captured — `restoreHiddenTests()` checks out the commit's real test files from `<commit-sha>` and runs `verify`.

---

## Configuration & JSON Schema Reference

Add `$schema` to `prove-it.config.json` (or import `./schema.json` directly from the package) for IDE autocompletion and inline validation:

```json
{
  "$schema": "https://raw.githubusercontent.com/kim40404/prove-it/main/schema.json",
  "repo": ".",
  "agent": "claude",
  "model": "sonnet",
  "runsPerArm": 5,
  "parallel": 2,
  "timeoutSec": 900,
  "verifyTimeoutSec": 300,
  "setup": null,
  "linkNodeModules": true,
  "isolateUserConfig": true,
  "compareTo": "baseline",
  "extraArgs": ["--max-turns", "40"],
  "arms": [
    { "name": "baseline", "type": "baseline" },
    { "name": "team-rules", "type": "claude-md", "path": "CLAUDE.md" },
    {
      "name": "ponytail",
      "type": "skill",
      "source": "DietrichGebert/ponytail/skills/ponytail"
    },
    {
      "name": "ponytail+team-rules",
      "type": "skill",
      "source": "DietrichGebert/ponytail/skills/ponytail",
      "withClaudeMd": true
    },
    {
      "name": "custom-mcp",
      "type": "files",
      "files": {
        ".mcp.json": "./bench/mcp.candidate.json",
        "CLAUDE.md": "./CLAUDE.md"
      }
    }
  ],
  "tasks": [
    {
      "id": "validate-iso-dates",
      "prompt": "Update parseIsoDate() in src/date.ts to throw a RangeError on out-of-range calendar days.",
      "verify": "npm test -- test/date.test.js",
      "base": "HEAD",
      "timeoutSec": 600,
      "verifyTimeoutSec": 120,
      "hiddenTests": {
        "ref": "a1b2c3d",
        "paths": ["test/date.test.js"]
      }
    }
  ]
}
```

### Top-Level Fields

| Field | Type | Default | Description |
|---|---|---|---|
| `repo` | `string` | `"."` | Target repository or folder (resolved relative to the config file). Supports both git repos (via `git worktree`) and plain directories / non-git subfolders (via isolated snapshot copy). |
| `agent` | `"claude" \| "codex" \| "command"` | `"claude"` | Headless agent driver. |
| `agentCommand` | `string \| null` | `null` | Shell command template required when `agent === "command"`. Supports `{prompt_file}`, `{workdir}`, `{config_dir}` placeholders plus `PROVE_IT_PROMPT`, `PROVE_IT_PROMPT_FILE`, `PROVE_IT_TASK_ID`, and `PROVE_IT_WORKDIR` env vars. |
| `model` | `string \| null` | `null` | Model identifier passed via `--model` (`null` uses the agent CLI's default). |
| `runsPerArm` | `integer >= 1` | `3` | Independent repetitions per `(task, arm)` pair. With a single task, use at least `5`: fewer runs cannot confirm a saving. |
| `parallel` | `integer >= 1` | `1` | Maximum concurrent workspace cells. Git worktree mutations are serialized safely with an internal mutex. |
| `timeoutSec` | `integer >= 1` | `900` | Per-run agent execution timeout in seconds (kills the entire process tree on timeout, including `taskkill /T /F` on Windows). |
| `verifyTimeoutSec` | `integer >= 1` | `300` | Verification command timeout in seconds. |
| `setup` | `string \| null` | `null` | Optional shell command executed inside each workspace after arm installation and before the setup commit (e.g., `"npm run build"`). |
| `linkNodeModules` | `boolean` | `true` | Links `<repo>/node_modules` into each workspace (`junction` on Windows, `dir` symlink on macOS/Linux) to avoid per-run installs. |
| `isolateUserConfig` | `boolean` | `true` | Passes `--setting-sources project,local` to Claude Code so `~/.claude` user skills and global `CLAUDE.md` do not contaminate arms. |
| `dangerouslySkipPermissions` | `boolean` | `false` | Keeps Claude Code's normal permission checks enabled by default. Only opt in (`true`) inside an isolated container or ephemeral VM; for unattended local runs, prefer scoped `--allowedTools` in `extraArgs` or `agentwall` hooks. |
| `compareTo` | `string \| null` | First arm's `name` | Reference arm for delta and verdict calculations. |
| `extraArgs` | `string[]` | `[]` | Additional CLI flags forwarded to `claude` or `codex`. |
| `strip` | `string[]` | Built-in `STRIP` list | Instruction paths purged from every workspace prior to arm setup. Defaults to `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `.claude/CLAUDE.md`, `.claude/skills`, `.cursor/rules`, and `.github/copilot-instructions.md`. |

### Arm Types (`ArmConfig`)

| `type` | Required / Optional Fields | Workspace Behavior |
|---|---|---|
| `"baseline"` | `name` | Leaves the workspace completely stripped of all instruction, skill, and rules files. |
| `"claude-md"` | `name`, optional `path` (defaults to `<repo>/CLAUDE.md`) | Writes the markdown file to both `CLAUDE.md` and `AGENTS.md` in the workspace root. |
| `"skill"` | `name`, `source`, optional `withClaudeMd` (`boolean \| string`) | Resolves local folders or GitHub specs (`owner/repo`, `owner/repo/sub/path`, `owner/repo#ref`, or full GitHub tree URLs — shallow-cloned once into `~/.cache/prove-it/skills`). Installs all discovered `SKILL.md` directories into `.claude/skills/<skill-name>/`, optionally includes `CLAUDE.md`, and mirrors concatenated skill instructions to `AGENTS.md` for non-Claude agents. |
| `"files"` | `name`, `files` (`Record<workspaceRelPath, localSrcPath>`) | Copies arbitrary files or directories into the workspace (ideal for `.mcp.json`, `.cursor/rules`, hooks, or custom agent configs). |

### Supported Agent Runners

| Runner | Invocation | Extracted Telemetry |
|---|---|---|
| `claude` | `claude -p --output-format json [--setting-sources project,local] [--model M]` (prompt on `stdin`; keeps normal permission checks by default; override binary via `claudeBin` or `PROVE_IT_CLAUDE_BIN`) | `costUsd`, `inputTokens` (input + cache creation + cache read), `outputTokens`, `turns`, `durationMs` |
| `codex` | `codex exec --json --sandbox workspace-write --skip-git-repo-check [--model M] -` (prompt on `stdin`; override binary via `codexBin` or `PROVE_IT_CODEX_BIN`) | `inputTokens`, `outputTokens`, `turns`, `durationMs` |
| `command` | Custom `agentCommand` shell template | `durationMs`, plus `costUsd`, `inputTokens`, `outputTokens`, `turns` if the final stdout line is JSON (`{"cost_usd": 0.04, "input_tokens": 1200, "output_tokens": 350, "turns": 4}`) |

---

## Full CLI Reference

```text
prove-it wizard
prove-it init     [-c FILE] [--from-git N [--paths GLOB]] [--verify CMD] [--skill SOURCE] [--force]
prove-it validate [-c FILE]
prove-it plan     [-c FILE] [--runs N] [--parallel N] [--agent A] [--model M] [--skill SOURCE] [--tasks id1,id2]
prove-it run      [-c FILE] [--runs N] [--parallel N] [--agent A] [--model M] [--skill SOURCE] [--tasks id1,id2] [--out DIR] [--keep]
prove-it report   <results-dir> [--format markdown]
prove-it mcp
prove-it --help | --version
```

| Command / Flag | Description |
|---|---|
| `wizard` | Launches the interactive guided menu (`node:readline/promises`) for initializing, running, validating, or reporting benchmarks (also auto-launches when `prove-it` is run with 0 args in an interactive TTY). |
| `init` | Scaffolds `prove-it.config.json` (omitting the `claude-md` arm automatically if the repo has no `CLAUDE.md`) and appends `.prove-it/` to `.gitignore`. |
| `validate` | Validates `prove-it.config.json` against all arm, task, and schema constraints and prints total planned runs. |
| `mcp` | Starts the built-in zero-dependency JSON-RPC 2.0 stdio MCP server (`prove_it_validate_config`, `prove_it_extract_git_tasks`, `prove_it_summarize_results`). |
| `init --from-git N` | Extracts up to `N` tasks from git commits that modified both source and test files. |
| `init --from-git N --paths GLOB` | Requires both a source file and a test file matching the quoted Git glob. Use `"src/auth/**"` for a subtree or `"*.py"` for any directory. All changed tests in a selected commit stay held out. |
| `init --verify CMD` | Sets the `verify` shell command on generated tasks (default: `"npm test"`). |
| `init --skill SRC` | Configures the skill arm's `source` and derived `name`. |
| `init --force` | Overwrites an existing `prove-it.config.json`. |
| `plan` | Validates configuration, applies CLI overrides, and prints the execution plan without running agents. |
| `run --runs N` | Overrides `runsPerArm`. |
| `run --parallel N` | Overrides worker pool concurrency (`parallel`). |
| `run --agent A` | Overrides `agent` (`claude`, `codex`, or `command`). |
| `run --model M` | Overrides `model`. |
| `run --skill SRC` | Replaces configured skill arms with a single skill arm from `SRC` for quick ad-hoc testing. |
| `run --tasks a,b` | Filters execution to a comma-separated subset of task IDs. |
| `run --out DIR` | Writes artifacts to `DIR` instead of `<repo>/.prove-it/<timestamp>`. |
| `run --keep` | Preserves temporary workspace directories on disk after completion and records `workspace` paths in `results.jsonl` for post-mortem debugging. |
| `report <dir>` | Recomputes statistical analysis and regenerates `report.html`, `report.md`, `summary.json`, and `badge-*.svg` from an existing `results.jsonl` + `config.json`. |
| `report <dir> --format markdown` | Prints a compact PR comment with pass rates, confidence intervals, cost changes and verdicts. Redirect stdout to a file or `"$GITHUB_STEP_SUMMARY"`. Saved reports stay untouched. |

**Exit Codes:**
- `0` — Command completed cleanly (note: `run` exits `0` regardless of whether the statistical verdict is `PROVEN` or `HURTS`; inspect `summary.json` in CI gates as shown below).
- `2` — Configuration validation error or invalid CLI usage.
- `1` — Unhandled runtime failure or early abort (when the first $\ge 3$ runs all fail inside the agent binary, e.g., missing API credentials).

---

## Programmatic TypeScript API

`prove-it` is written in strict TypeScript (`NodeNext` ESM) and exports its full orchestration, task extraction, statistical analysis, and report generation pipeline with complete `.d.ts` declarations and zero runtime dependencies:

```typescript
import {
  normalizeConfig,
  tasksFromGit,
  runExperiment,
  analyzeResults,
  generateReports,
  bootstrapDiff,
  pairedPermutationTest,
  wilson,
  type ProveItConfig,
  type ExperimentRunOutput,
  type VerdictKind,
} from 'prove-it';

const tasks = await tasksFromGit('/path/to/repo', {
  count: 4,
  verify: 'npm test',
});

const config: ProveItConfig = normalizeConfig(
  {
    repo: '/path/to/repo',
    agent: 'claude',
    model: 'sonnet',
    runsPerArm: 5,
    parallel: 2,
    arms: [
      { name: 'baseline', type: 'baseline' },
      { name: 'candidate-skill', type: 'skill', source: './skills/candidate' },
    ],
    tasks,
  },
  '/path/to/repo',
);

const outcome: ExperimentRunOutput = await runExperiment(config, {
  outDir: '/path/to/repo/.prove-it/nightly',
  onResult: (rec) => {
    console.log(`[${rec.arm}] ${rec.task} #${rec.run}: passed=${rec.passed} cost=$${rec.costUsd ?? 0}`);
  },
});

const candidate = outcome.analysis.comparisons['candidate-skill'];
const verdict: VerdictKind = candidate.verdict;
console.log(`Verdict: ${verdict} (${candidate.headline})`);

// One [baseline, candidate] observation per independent task, in matching units.
// Incomplete pairs are omitted. Below three pairs the two-sided pValue is null.
const paired = pairedPermutationTest([[15, 17], [42, 41], [9, 12]], { seed: 42 });
// diff is the mean candidate minus baseline. This does not change report verdicts.

// Standalone statistical primitives:
const passInterval = wilson(18, 20); // { p: 0.9, lo: 0.699..., hi: 0.972... }
const costDelta = bootstrapDiff([0.12, 0.14, 0.11, 0.13], [0.06, 0.07, 0.06, 0.05], { seed: 42 });
```

---

## Python Agent Adapter & JSONL Inspector

Benchmarking a custom Python agent (LangGraph, DSPy, LiteLLM, CrewAI, or an internal SDK loop) on a `pytest` codebase? [`python/prove_it_adapter.py`](./python/prove_it_adapter.py) provides a zero-dependency, type-annotated Python 3.9+ bridge matching `prove-it`'s `"agent": "command"` contract plus an offline `results.jsonl` statistical inspector:

```python
# agent_runner.py — wrap any Python agent callable for prove-it
from pathlib import Path
from python.prove_it_adapter import run_callable_agent

def solve_task(prompt: str, workdir: Path) -> dict:
    # Run your LangGraph / DSPy / LiteLLM / CrewAI agent inside the isolated worktree (`workdir`)
    resp = my_langgraph_agent.invoke({"prompt": prompt, "repo": str(workdir)})
    return {
        "cost_usd": resp.cost_usd,
        "input_tokens": resp.input_tokens,
        "output_tokens": resp.output_tokens,
        "turns": resp.steps,
    }

if __name__ == "__main__":
    run_callable_agent(solve_task)
```

- **`emit_metrics(cost_usd, input_tokens, output_tokens, turns)`** — Flushes the exact single-line JSON telemetry payload parsed by `prove-it`'s `command` runner.
- **`run_callable_agent(fn)`** — Reads `PROVE_IT_PROMPT` / `PROVE_IT_PROMPT_FILE` and `PROVE_IT_WORKDIR`, switches into the isolated worktree safely, invokes `fn`, and emits final telemetry automatically.
- **`build_pytest_config(tasks, ...)`** — Generates a schema-valid `prove-it.config.json` tailored for Python repositories (`"linkNodeModules": false`, `"verify": "pytest -q"`).
- **`summarize_results_jsonl(path)` & CLI** — Computes per-arm pass rates, 95% Wilson intervals, mean USD cost, mean tokens, and mean diff lines directly from `results.jsonl`:

```bash
python python/prove_it_adapter.py --inspect .prove-it/latest/results.jsonl
python python/prove_it_adapter.py --inspect .prove-it/latest/results.jsonl --json
python python/prove_it_adapter.py --self-test
```

---

## CI/CD Skill Regression Gate Recipe

If you maintain an open-source skill repository or an internal engineering `CLAUDE.md`, run `prove-it` on pull requests or nightly schedules to block prompt regressions (`HURTS` / `WORSE`) and publish HTML + SVG artifacts.

`prove-it` includes a ready-to-run Bash gate at [`scripts/prove-ci-gate.sh`](./scripts/prove-ci-gate.sh) that executes the benchmark (or evaluates an existing output directory with `--skip-run`), posts `report.md` to `$GITHUB_STEP_SUMMARY`, and exits `1` on `HURTS` or `WORSE` (or requires `PROVEN` when `--require-proven` is passed):

```bash
# Run benchmark + enforce non-regression gate in one step:
./scripts/prove-ci-gate.sh -c prove-it.config.json -o .prove-it/ci-run

# Or inspect an already-completed run directory (strict mode requires PROVEN):
./scripts/prove-ci-gate.sh --skip-run -o .prove-it/ci-run --require-proven
```

Full GitHub Actions workflow:

```yaml
name: Skill Benchmark Gate
on:
  pull_request:
    paths:
      - 'skills/**'
      - 'CLAUDE.md'
      - 'prove-it.config.json'
  workflow_dispatch:

jobs:
  prove-it:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install project & Claude Code CLI
        run: |
          npm ci
          npm install -g @anthropic-ai/claude-code

      - name: Execute A/B experiment
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: npx prove-it-cli run -c prove-it.config.json --out .prove-it/ci-run

      - name: Post Markdown summary to GitHub Step Summary
        if: always()
        run: cat .prove-it/ci-run/report.md >> "$GITHUB_STEP_SUMMARY"

      - name: Upload HTML report, badges & raw JSONL
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: prove-it-benchmark-report
          path: .prove-it/ci-run/

      - name: Enforce statistical non-regression gate
        run: ./scripts/prove-ci-gate.sh --skip-run -o .prove-it/ci-run
```

---

## Experimental Design Best Practices

1. **Power your sample (`tasks × runsPerArm ≥ 15–20`).** Below ~10 observations per arm, agent variance dominates and `prove-it` will honestly report `INCONCLUSIVE`. A balanced `4 tasks × 5 runs` (20 observations per arm) reliably separates ≥15–20% cost/token effects and meaningful pass-rate shifts.
2. **Benchmark against your *actual* status quo, not just an empty baseline.** Always include `{ "name": "current-claude-md", "type": "claude-md" }` and a combined `{ "type": "skill", ..., "withClaudeMd": true }` arm, then set `"compareTo": "current-claude-md"`. Many viral skills beat a zero-context baseline while losing to a 30-line project `CLAUDE.md` you already own.
3. **Eliminate user-config leakage on Codex.** Claude Code runs automatically isolate user settings via `--setting-sources project,local`. The Codex CLI currently has no equivalent flag and always loads `~/.codex/AGENTS.md`; temporarily move `~/.codex/AGENTS.md` aside before running Codex experiments.
4. **Verify deterministic ground truth.** Ensure every `verify` command exits `0` cleanly on solved code, exits non-zero before the task is solved, and does not depend on flaky external network services.
5. **Security, permissions & provider data flow.**
   - **Normal permission checks by default:** The `claude` runner keeps Claude Code's normal permission checks enabled by default (`dangerouslySkipPermissions: false`). A disposable `git worktree` isolates the git checkout on disk so trials never dirty your working copy, **not** an OS-level process sandbox — the spawned agent CLI still has access to whatever files, environment variables, and network endpoints your OS user process can access. For unattended headless runs, configure scoped `--allowedTools` in `extraArgs`, pair with [`agentwall`](https://github.com/kim40404/agentwall) `PreToolUse` hooks, or execute inside an isolated container/ephemeral VM before opting into `"dangerouslySkipPermissions": true`.
   - **What live runs send to your chosen provider:** During live trials (`prove-it run`), your configured agent CLI (`claude`, `codex`, or custom `agentCommand`) sends each task prompt plus any repository files, diffs, and tool outputs the agent reads inside the disposable worktree to your chosen LLM provider under your own CLI credentials. `prove-it` itself collects zero telemetry; offline `npm run demo`, `prove-it report`, and the local `stdio` MCP tools make zero network requests.

---

## In-Agent Skill Usage

`prove-it` ships its own agent skill at [`skills/prove-it/SKILL.md`](./skills/prove-it/SKILL.md) so you can ask Claude Code or Codex directly: *"Prove whether `owner/repo/skills/foo` helps on this repository."* The skill discovers your test runner, initializes tasks from git history, runs `prove-it plan`, pauses for budget confirmation before spending API credits, and summarizes the resulting confidence intervals without ever rounding `INCONCLUSIVE` into a win.

```bash
git clone --depth 1 https://github.com/kim40404/prove-it.git /tmp/prove-it
mkdir -p .claude/skills && cp -r /tmp/prove-it/skills/prove-it .claude/skills/
```

---

## Development

```bash
npm install          # installs devDependencies only (typescript + @types/node; 0 runtime deps)
npm run typecheck    # strict TypeScript verification (tsc --noEmit)
npm run build        # compiles src/*.ts -> dist/*.js + .d.ts + source maps
npm test             # builds & runs all 29 unit + real git-worktree E2E + MCP/wizard + Python adapter tests
npm run demo         # executes the 16-run offline simulated experiment
```

**Requirements:** Node.js ≥ 18.17, Git ≥ 2.20 (plus optional Python ≥ 3.9 for `python/prove_it_adapter.py`). Verified across Ubuntu, macOS, and Windows on Node 18, 20, and 22. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for architecture details, statistical invariance rules, and instructions on adding new agent runners.

---

## Roadmap

- [ ] **Resumable experiments (`--resume <dir>`)** — continue interrupted runs from partial `results.jsonl` checkpoints
- [ ] **Hard budget circuit breaker (`--max-cost <usd>`)** — halt worker pool cleanly once cumulative spend crosses a threshold
- [x] **Task-paired analysis** — bootstrap resampling and a shuffle test within task blocks for higher statistical power on heterogeneous task suites
- [ ] **Additional first-class runners** — Cursor CLI and Gemini CLI adapters with native token/cost telemetry
- [ ] **Reusable GitHub Action (`kim40404/prove-it@v1`)** — turn-key PR comment + SVG badge updater for skill maintainers
- [ ] **Open Skill Leaderboard** — reproducible `prove-it.config.json` + `results.jsonl` benchmarks across the most-starred community skills

---

## Open-Core Editions: Free Local CLI vs. Managed Cloud & Engineering Services

| Edition | Who It's For | Capabilities Included | Get Started |
| :--- | :--- | :--- | :--- |
| **Community CLI (`MIT`, Free)** | Individual devs benchmarking locally | Local git-worktree A/B runner & `stdio` MCP; runs on your own workstation compute & LLM keys. | `npx prove-it-cli init` |
| **Managed Cloud Evaluation API** | CI/CD pipelines & SaaS platforms | Hosted statistical evaluation & Wilson CI endpoints with zero local setup and managed REST SLA. | [RapidAPI ($0–$49/mo)](https://rapidapi.com/KimiSilalahi766/api/ai-agent-security-firewall-and-qa-suite) · [Apify Store](https://apify.com/kimsangsilalahi) |
| **Enterprise CI Gates & Custom MCP** | Engineering teams shipping AI agents | **[Enterprise CI Non-Regression Gate Pack ($19)](https://ko-fi.com/s/82815aa626)** or **[Custom MCP + AgentWall Guardrails ($750)](https://contra.com/s/UOQPPc6r-custom-mcp-server-and-sub-millisecond-agent-security-guardrail)**. | [Hire on Contra](https://contra.com/kimsang_silalahi_akl5uz44/services) |

- **Zero-Install Remote Streamable HTTP MCP URL:** `https://kimsang-agent-suite.vercel.app/api/mcp/prove-it`
- **Glama Online Inspector:** [glama.ai/mcp/servers/kim40404/prove-it](https://glama.ai/mcp/servers/kim40404/prove-it) · **Official Anthropic MCP Registry:** `io.github.kim40404/prove-it`
- 👨‍💻 **Author:** Built by **Kimsang Silalahi** ([GitHub](https://github.com/kim40404) · [Portfolio](https://kimsilalahi.vercel.app) · [Contra](https://contra.com/kimsang_silalahi_akl5uz44) · [YouTube](https://www.youtube.com/@Kimsang_Silalahi) · [kimsilalahi@gmail.com](mailto:kimsilalahi@gmail.com)).

---

## License

[MIT](./LICENSE) © Kimsang Silalahi
