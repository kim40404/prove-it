#!/usr/bin/env python3
"""Zero-dependency Python 3.9+ benchmark adapter & JSONL inspector for prove-it.

Bridges Python coding/research agents (LangGraph, DSPy, LiteLLM, CrewAI, custom
LLM loops) and pytest repositories with prove-it's ``"agent": "command"`` runner
contract, and inspects ``results.jsonl`` experiment logs without Node.js.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import inspect
import io
import json
import math
import os
from pathlib import Path
import sys
import tempfile
from typing import Any, Callable, Mapping, Sequence, TextIO

__all__ = [
    "ArmStats", "build_pytest_config", "emit_metrics", "format_summary_table",
    "run_callable_agent", "summarize_results_jsonl", "wilson_interval",
]


@dataclass(frozen=True)
class ArmStats:
    """Aggregated per-arm benchmark statistics computed from results.jsonl."""

    arm: str
    runs: int
    passes: int
    pass_rate: float
    wilson_lo: float
    wilson_hi: float
    mean_cost_usd: float | None
    mean_tokens: float | None
    mean_lines_changed: float | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "arm": self.arm,
            "runs": self.runs,
            "passes": self.passes,
            "pass_rate": round(self.pass_rate, 6),
            "wilson_95": [round(self.wilson_lo, 6), round(self.wilson_hi, 6)],
            "mean_cost_usd": round(self.mean_cost_usd, 6) if self.mean_cost_usd is not None else None,
            "mean_tokens": round(self.mean_tokens, 2) if self.mean_tokens is not None else None,
            "mean_lines_changed": round(self.mean_lines_changed, 2) if self.mean_lines_changed is not None else None,
        }


def emit_metrics(
    cost_usd: float | None = None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    turns: int | None = None,
    *,
    stream: TextIO | None = None,
) -> str:
    """Emit prove-it's final-line stdout JSON telemetry contract and return the line."""
    payload: dict[str, int | float] = {}
    if cost_usd is not None and math.isfinite(float(cost_usd)):
        payload["cost_usd"] = round(float(cost_usd), 6)
    for key, val in (("input_tokens", input_tokens), ("output_tokens", output_tokens), ("turns", turns)):
        if val is not None and math.isfinite(float(val)):
            payload[key] = int(val)
    line = json.dumps(payload, separators=(",", ":"), allow_nan=False)
    target = sys.stdout if stream is None else stream
    target.write(line + "\n")
    target.flush()
    return line


def run_callable_agent(
    fn: Callable[..., Mapping[str, Any] | None],
    *,
    env: Mapping[str, str] | None = None,
    stream: TextIO | None = None,
) -> dict[str, int | float]:
    """Execute ``fn`` inside ``PROVE_IT_WORKDIR`` with ``PROVE_IT_PROMPT`` and emit telemetry."""
    source_env = os.environ if env is None else env
    workdir = Path(source_env.get("PROVE_IT_WORKDIR") or os.getcwd()).resolve()
    prompt = source_env.get("PROVE_IT_PROMPT")
    if not prompt:
        prompt_file = source_env.get("PROVE_IT_PROMPT_FILE")
        if prompt_file and Path(prompt_file).is_file():
            prompt = Path(prompt_file).read_text(encoding="utf-8")
    if not prompt:
        raise ValueError("Missing PROVE_IT_PROMPT (and readable PROVE_IT_PROMPT_FILE)")

    previous_cwd = Path.cwd()
    os.chdir(workdir)
    try:
        params = list(inspect.signature(fn).parameters.values())
        accepts_workdir = any(p.kind == inspect.Parameter.VAR_POSITIONAL for p in params) or len(params) >= 2
        result = fn(prompt, workdir) if accepts_workdir else fn(prompt)
    finally:
        os.chdir(previous_cwd)

    m = dict(result) if isinstance(result, Mapping) else {}
    line = emit_metrics(m.get("cost_usd"), m.get("input_tokens"), m.get("output_tokens"), m.get("turns"), stream=stream)
    return json.loads(line)


def wilson_interval(successes: int, n: int, z: float = 1.959964) -> tuple[float, float]:
    """95% Wilson score confidence interval matching src/stats.ts."""
    if n <= 0:
        return (0.0, 0.0)
    p = successes / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p)) / n + (z * z) / (4.0 * n * n))) / denom
    return (0.0 if successes == 0 else max(0.0, center - half), 1.0 if successes == n else min(1.0, center + half))


def _mean_finite(values: Sequence[Any]) -> float | None:
    nums = [float(v) for v in values if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)]
    return (sum(nums) / len(nums)) if nums else None


def _row_tokens(r: Mapping[str, Any]) -> Any:
    if r.get("totalTokens") is not None:
        return r.get("totalTokens")
    if r.get("inputTokens") is not None or r.get("outputTokens") is not None:
        return (r.get("inputTokens") or 0) + (r.get("outputTokens") or 0)
    return None


def summarize_results_jsonl(path: str | Path) -> dict[str, ArmStats]:
    """Compute per-arm pass rate, 95% Wilson bounds, mean cost, tokens, and diff lines."""
    grouped: dict[str, list[dict[str, Any]]] = {}
    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        if raw.strip():
            rec = json.loads(raw)
            grouped.setdefault(str(rec["arm"]), []).append(rec)

    summary: dict[str, ArmStats] = {}
    for arm, rows in grouped.items():
        runs = len(rows)
        passes = sum(1 for r in rows if r.get("passed") is True)
        lo, hi = wilson_interval(passes, runs)
        summary[arm] = ArmStats(
            arm=arm, runs=runs, passes=passes, pass_rate=(passes / runs) if runs else 0.0,
            wilson_lo=lo, wilson_hi=hi,
            mean_cost_usd=_mean_finite([r.get("costUsd") for r in rows]),
            mean_tokens=_mean_finite([_row_tokens(r) for r in rows]),
            mean_lines_changed=_mean_finite([r.get("linesChanged") for r in rows]),
        )
    return summary


def format_summary_table(stats: Mapping[str, ArmStats]) -> str:
    """Render a GFM table from summarize_results_jsonl() output."""
    lines = ["| Arm | Pass rate (95% Wilson) | Mean cost | Mean tokens | Mean diff lines |", "|---|---|---|---|---|"]
    for s in stats.values():
        cost = f"${s.mean_cost_usd:.3f}" if s.mean_cost_usd is not None else "—"
        tok = f"{round(s.mean_tokens):,}" if s.mean_tokens is not None else "—"
        diff = f"{s.mean_lines_changed:.1f}" if s.mean_lines_changed is not None else "—"
        pct = f"{s.pass_rate * 100:.0f}% ({s.passes}/{s.runs}) [{s.wilson_lo * 100:.0f}%–{s.wilson_hi * 100:.0f}%]"
        lines.append(f"| `{s.arm}` | {pct} | {cost} | {tok} | {diff} |")
    return "\n".join(lines)


def build_pytest_config(
    tasks: Sequence[Mapping[str, str]],
    *,
    agent_command: str = "python agent_runner.py",
    skill_source: str | None = None,
    claude_md: str | None = "CLAUDE.md",
    runs_per_arm: int = 5,
    parallel: int = 2,
    pytest_cmd: str = "pytest -q",
) -> dict[str, Any]:
    """Build a prove-it.config.json dict tailored for Python / pytest repositories."""
    arms: list[dict[str, Any]] = [{"name": "baseline", "type": "baseline"}]
    if claude_md:
        arms.append({"name": "project-rules", "type": "claude-md", "path": claude_md})
    if skill_source:
        arms.append({"name": Path(skill_source.rstrip("/")).name or "candidate-skill", "type": "skill", "source": skill_source})
    return {
        "repo": ".", "agent": "command", "agentCommand": agent_command,
        "runsPerArm": runs_per_arm, "parallel": parallel, "linkNodeModules": False, "arms": arms,
        "tasks": [{"id": t["id"], "prompt": t["prompt"], "verify": t.get("verify", pytest_cmd)} for t in tasks],
    }


def _run_self_test() -> None:
    buf = io.StringIO()
    raw = emit_metrics(cost_usd=0.04125, input_tokens=1400, output_tokens=260, turns=3, stream=buf)
    assert json.loads(raw) == {"cost_usd": 0.04125, "input_tokens": 1400, "output_tokens": 260, "turns": 3}
    with tempfile.TemporaryDirectory() as tmp:
        work, agent_out = Path(tmp), io.StringIO()
        emitted = run_callable_agent(
            lambda prompt, wd: ((wd / "solved.py").write_text(prompt, encoding="utf-8"), {"cost_usd": 0.015, "input_tokens": 500, "output_tokens": 80, "turns": 2})[1],
            env={"PROVE_IT_PROMPT": "ANSWER = 42\n", "PROVE_IT_WORKDIR": str(work)}, stream=agent_out,
        )
        assert (work / "solved.py").read_text(encoding="utf-8") == "ANSWER = 42\n"
        assert emitted["cost_usd"] == 0.015 and json.loads(agent_out.getvalue().strip())["turns"] == 2
        jsonl = work / "results.jsonl"
        rows = [
            {"arm": "baseline", "passed": True, "costUsd": 0.08, "totalTokens": 2000, "linesChanged": 14},
            {"arm": "baseline", "passed": False, "costUsd": 0.10, "totalTokens": 2400, "linesChanged": 20},
            {"arm": "skill", "passed": True, "costUsd": 0.04, "totalTokens": 1100, "linesChanged": 4},
            {"arm": "skill", "passed": True, "costUsd": 0.05, "totalTokens": 1300, "linesChanged": 6},
        ]
        jsonl.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
        stats = summarize_results_jsonl(jsonl)
        assert stats["baseline"].pass_rate == 0.5 and math.isclose(stats["baseline"].mean_cost_usd or 0, 0.09)
        assert stats["skill"].pass_rate == 1.0 and stats["skill"].mean_lines_changed == 5.0
        assert "| `skill` |" in format_summary_table(stats)
    cfg = build_pytest_config([{"id": "fix-decimal", "prompt": "Fix quantize_amount()."}], skill_source="org/repo/skills/py-min")
    assert cfg["agent"] == "command" and cfg["linkNodeModules"] is False and len(cfg["arms"]) == 3 and cfg["tasks"][0]["verify"] == "pytest -q"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="prove-it Python agent adapter & results.jsonl inspector")
    parser.add_argument("--self-test", action="store_true", help="Run built-in contract verification tests")
    parser.add_argument("--inspect", metavar="RESULTS_JSONL", help="Summarize a prove-it results.jsonl file")
    parser.add_argument("--json", action="store_true", help="Output --inspect summary as JSON")
    parser.add_argument("--emit", action="store_true", help="Emit a single prove-it telemetry JSON line")
    parser.add_argument("--cost-usd", type=float, default=None)
    parser.add_argument("--input-tokens", type=int, default=None)
    parser.add_argument("--output-tokens", type=int, default=None)
    parser.add_argument("--turns", type=int, default=None)
    args = parser.parse_args(argv)
    if args.self_test:
        _run_self_test()
        print("prove_it_adapter self-test: OK")
        return 0
    if args.emit:
        emit_metrics(args.cost_usd, args.input_tokens, args.output_tokens, args.turns)
        return 0
    if args.inspect:
        stats = summarize_results_jsonl(args.inspect)
        print(json.dumps({k: v.to_dict() for k, v in stats.items()}, indent=2) if args.json else format_summary_table(stats))
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
