<div align="center">

# prove-it

**Does that viral skill actually help on *your* repo? Prove it.**

A/B test any agent skill, `CLAUDE.md` or rules file against a clean baseline on your own code,
with real pass rates, cost, tokens and diff size, plus 95% confidence intervals and a badge you can share.

[![CI](https://github.com/kim40404/prove-it/actions/workflows/ci.yml/badge.svg)](https://github.com/kim40404/prove-it/actions)
![node](https://img.shields.io/badge/node-%E2%89%A518.17-339933)
![deps](https://img.shields.io/badge/dependencies-0-brightgreen)
![license](https://img.shields.io/badge/license-MIT-blue)

```bash
npx prove-it init --from-git 5 --verify "npm test" --skill DietrichGebert/ponytail/skills/ponytail
npx prove-it run --runs 5
```

</div>

---

## Why

Every week a new skill promises "−50% tokens" or "senior-level code". Almost none of those claims
were measured on a repo like yours, with your `CLAUDE.md` already in place. Some were measured with
a broken baseline and had to be corrected after they went viral.

`prove-it` answers one question with numbers: **with this skill installed, does my agent pass more of
my tasks, for less money, with smaller diffs?**

## What you get

```
minimal-diff vs baseline: PROVEN — −52% cost · −46% tokens · 8 runs

| Metric        | baseline       | minimal-diff    |
|---------------|----------------|-----------------|
| Pass rate     | 75% [41%–93%]  | 100% [68%–100%] |
| Cost (USD)    | $0.082         | $0.039          |
| Lines changed | 17             | 3               |

Δ vs baseline (95% bootstrap CI)
| Cost          | −52% [−$0.043, −$0.043] ✅ |
| Lines changed | −82% [−19, −7] ✅          |
| Pass rate     | +25 pts [+0, +63] ➖        |
```

- `report.html`: a self-contained page with verdict cards, charts, per-task and per-run tables and every diff.
- `report.md`: paste into a PR, issue or README.
- `badge-<arm>.svg`: put the result on your skill's README.
- `results.jsonl`: raw data, one line per run. Regenerate the report any time with `prove-it report`.

Try the offline demo (no API key, no cost; it uses a simulated agent):

```bash
git clone https://github.com/kim40404/prove-it && cd prove-it
npm run demo
open examples/demo/.prove-it/demo/report.html
```

## How it works

```
for run in 1..N:                     # interleaved, so every arm sees the same conditions
  for task in tasks:
    for arm in [baseline, your CLAUDE.md, skill, ...]:
      1. fresh git worktree at the task's base commit     (your checkout is never touched)
      2. strip CLAUDE.md / AGENTS.md / .claude/skills / .cursor/rules  → a clean baseline
      3. install the arm (skill → .claude/skills/<name>, CLAUDE.md, or any files)
      4. commit that setup, so the arm's own files never count as "agent diff"
      5. run the agent headless (claude -p / codex exec / any command)
      6. measure: diff lines, tokens, cost, time
      7. restore hidden tests (if any), run your verify command → pass / fail
```

Then for each arm versus the reference arm it computes the mean difference and a **95% percentile
bootstrap interval** (seeded, so reports are reproducible). A metric is green or red only when the
whole interval is on one side of zero. Pass rates also get a Wilson score interval.

| Verdict | Meaning |
|---|---|
| **PROVEN** | Pass rate significantly better, or same pass rate and cheaper / smaller / faster with no significant regression |
| **MIXED** | Significantly better on some efficiency metrics, worse on others |
| **INCONCLUSIVE** | Nothing survives the confidence interval. Add runs or tasks |
| **WORSE** | Significantly worse on an efficiency metric, pass rate unchanged |
| **HURTS** | Pass rate significantly lower |

## Quick start

### 1. Create tasks from your own history (recommended)

```bash
npx prove-it init --from-git 5 --verify "npm test"
```

This picks the last 5 commits that changed **both source and test files** and turns each into a task,
SWE-bench style:

- the workspace starts at the commit's **parent**,
- the prompt is the commit message,
- the commit's test files are **hidden** from the agent and restored just before `verify` runs.

So the agent has to re-implement a change your team really made, and your real tests decide.

### 2. Or write tasks by hand

```jsonc
// prove-it.config.json
{
  "agent": "claude",            // claude | codex | command
  "model": null,                 // e.g. "sonnet"; null = the agent's default
  "runsPerArm": 5,
  "parallel": 2,
  "timeoutSec": 900,
  "setup": null,                 // e.g. "npm ci" (node_modules is linked from your repo by default)
  "arms": [
    { "name": "baseline", "type": "baseline" },
    { "name": "my-claude-md", "type": "claude-md", "path": "CLAUDE.md" },
    { "name": "ponytail", "type": "skill", "source": "DietrichGebert/ponytail/skills/ponytail" },
    { "name": "ponytail+mine", "type": "skill", "source": "DietrichGebert/ponytail/skills/ponytail", "withClaudeMd": true }
  ],
  "tasks": [
    {
      "id": "validate-dates",
      "prompt": "parseDate() must throw RangeError on invalid input. Add it.",
      "verify": "npm test -- dates"
    }
  ]
}
```

### 3. Check the plan, then run

```bash
npx prove-it plan
npx prove-it run
```

## Reference

### Commands

| Command | What it does |
|---|---|
| `init [--from-git N] [--verify CMD] [--skill SRC] [--force]` | Write `prove-it.config.json` and add `.prove-it/` to `.gitignore` |
| `plan [-c FILE]` | Show arms, tasks and the number of runs without running anything |
| `run [-c FILE] [--runs N] [--parallel N] [--agent A] [--model M] [--skill SRC] [--tasks id1,id2] [--out DIR] [--keep]` | Run the experiment. `--keep` leaves the worktrees on disk for inspection |
| `report <dir>` | Rebuild the reports from `results.jsonl` |

### Arm types

| Type | Fields | Effect in the workspace |
|---|---|---|
| `baseline` | | Nothing. All instruction files are stripped |
| `claude-md` | `path` (default `CLAUDE.md` of the repo) | Copied to `CLAUDE.md` and `AGENTS.md` |
| `skill` | `source`, optional `withClaudeMd` (true or a path) | Every `SKILL.md` folder under `source` goes to `.claude/skills/<name>/`. Non-Claude agents get the same text in `AGENTS.md` |
| `files` | `files`: `{ "workspace/path": "local/path" }` | Copies arbitrary files or folders: MCP configs (`.mcp.json`), `.cursor/rules`, hooks |

`source` can be a local folder, `owner/repo`, `owner/repo/sub/path`, `owner/repo#tag`, or a GitHub URL.
Remote sources are shallow-cloned once into `~/.cache/prove-it/skills`.

### Task fields

| Field | Required | Meaning |
|---|---|---|
| `id` | no | Defaults to `task-N` |
| `prompt` | yes | What the agent is asked to do |
| `verify` | yes | Shell command in the workspace. Exit code 0 = pass |
| `base` | no | Git ref the workspace starts from (default `HEAD`) |
| `hiddenTests` | no | `{ "ref": "<sha>", "paths": ["test/x.test.js"] }` restored before `verify` |
| `timeoutSec`, `verifyTimeoutSec` | no | Per-task overrides |

### Agents

| Agent | Command used | Metrics |
|---|---|---|
| `claude` | `claude -p --output-format json --dangerously-skip-permissions --setting-sources project,local [--model M]`, prompt on stdin | cost, tokens (incl. cache), turns, time |
| `codex` | `codex exec --json --sandbox workspace-write --skip-git-repo-check [--model M] -`, prompt on stdin | tokens, turns, time |
| `command` | `agentCommand` template with `{prompt_file}`, `{workdir}`, `{config_dir}`; env `PROVE_IT_PROMPT`, `PROVE_IT_PROMPT_FILE`, `PROVE_IT_TASK_ID` | time; plus cost/tokens if the last stdout line is JSON like `{"cost_usd":0.1,"input_tokens":10,"output_tokens":5}` |

Pass extra flags with `"extraArgs": ["--max-turns", "40"]`. Override binaries with `claudeBin` / `codexBin`
or `PROVE_IT_CLAUDE_BIN` / `PROVE_IT_CODEX_BIN`.

## Getting a trustworthy result

- **Runs matter more than tasks look like they do.** Agents are noisy. Below ~10 runs per arm you will mostly see INCONCLUSIVE. 4 tasks × 5 runs is a good start.
- **Compare against your real setup.** Include your own `CLAUDE.md` arm. A skill that beats an empty baseline can still lose to rules you already have.
- **Your user-level config is excluded.** Claude runs use `--setting-sources project,local`, so settings from `~/.claude` do not leak into the comparison. Set `"isolateUserConfig": false` to keep them. Codex has no equivalent: move `~/.codex/AGENTS.md` aside for a clean Codex run.
- **Budget.** Runs = tasks × arms × runsPerArm. Run `plan` first. Use `--model` with a cheaper model for a first pass.
- **Safety.** Agents run with permissions skipped, inside a throw-away worktree. They can still run any command on your machine. Only benchmark skills you would install anyway, or run inside a container or VM.

## Use it from inside your agent

This repo ships a skill at [`skills/prove-it/SKILL.md`](skills/prove-it/SKILL.md). Install it and ask your
agent: *"prove whether the ponytail skill helps on this repo"*. It will write the config, run `plan`, ask you
to confirm the budget, run the benchmark and summarize the report.

```bash
git clone --depth 1 https://github.com/kim40404/prove-it /tmp/prove-it
mkdir -p .claude/skills && cp -r /tmp/prove-it/skills/prove-it .claude/skills/
```

## Add your badge

```markdown
![prove-it](./docs/badge-ponytail.svg)
```

Commit the generated `badge-<arm>.svg` and link it to the `report.html` (or `report.md`) of the run.
Anyone can reproduce it with the same config.

## Development

```bash
npm test        # 21 tests: statistics, parsers, config validation, full end-to-end runs in real git worktrees
npm run demo    # offline demo with a simulated agent
```

Zero runtime dependencies. Node ≥ 18.17, git ≥ 2.20. Works on macOS, Linux and Windows.

## Roadmap

- [ ] Public leaderboard: the most-starred skills, benchmarked on the same open task set
- [ ] Cursor CLI and Gemini CLI runners
- [ ] Resume an interrupted run
- [ ] GitHub Action: benchmark a skill on every release

## License

MIT
