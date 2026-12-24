---
name: prove-it
description: Measure whether an agent skill, CLAUDE.md or rules file really helps on this repository by A/B testing it with the prove-it CLI. Use when the user asks if a skill "works", wants to compare skills or rules files, or wants numbers (pass rate, cost, tokens, diff size) for a claim like "this skill cuts tokens by 50%".
---

# prove-it

Use the `prove-it` CLI (`npx prove-it ...`) to benchmark instruction files on this repo.

## Steps

1. **Find the verify command.** Read package.json / Makefile / pyproject to find how tests run (e.g. `npm test`, `pytest -q`). Run it once; it must exit 0 on the current code. If it does not, stop and tell the user.
2. **Create the config.**
   - Prefer real history: `npx prove-it init --from-git 5 --verify "<cmd>" --skill <source>`.
   - If that finds no tasks, write 3–5 small, realistic tasks by hand in `prove-it.config.json`, each with a `verify` command that fails before the change and passes after it.
   - Always keep a `baseline` arm. Keep the `claude-md` arm if the repo has a CLAUDE.md.
3. **Show the plan and the budget.** Run `npx prove-it plan`. Tell the user how many agent runs this is and that each run is a full agent session that costs money. **Wait for the user's yes before `run`.**
4. **Run:** `npx prove-it run` (add `--model <cheaper model>` for a first pass if the user wants).
5. **Report.** Summarize `report.md`: the verdict per arm, the headline numbers, and which metrics were not significant. Point to `report.html`. Never round an INCONCLUSIVE result into a win.

## Rules

- Never edit the user's checkout to run a benchmark; prove-it uses throw-away git worktrees.
- Do not claim a skill "works" unless the verdict is PROVEN. Say INCONCLUSIVE when the interval crosses zero and suggest more runs.
- For Codex runs, mention that `~/.codex/AGENTS.md` also loads and can blur the comparison (Claude runs exclude user settings automatically).
