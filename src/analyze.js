import { mean, median, stdev, wilson, bootstrapDiff, judge } from './stats.js';

export const METRICS = [
  { key: 'passed', label: 'Pass rate', lowerIsBetter: false, fmt: 'pct' },
  { key: 'costUsd', label: 'Cost (USD)', lowerIsBetter: true, fmt: 'usd' },
  { key: 'totalTokens', label: 'Tokens', lowerIsBetter: true, fmt: 'int' },
  { key: 'linesChanged', label: 'Lines changed', lowerIsBetter: true, fmt: 'int' },
  { key: 'durationMs', label: 'Agent time', lowerIsBetter: true, fmt: 'ms' },
];

function values(rows, key) {
  return rows.map((r) => (key === 'passed' ? (r.passed ? 1 : 0) : r[key])).filter((v) => typeof v === 'number' && Number.isFinite(v));
}

/** Aggregate raw results into per-arm stats, comparisons against the reference arm and a verdict. */
export function analyze(results, { arms, compareTo, tasks }) {
  const armNames = arms.map((a) => a.name);
  const byArm = Object.fromEntries(armNames.map((n) => [n, results.filter((r) => r.arm === n)]));

  const summary = {};
  for (const name of armNames) {
    const rows = byArm[name];
    const passes = rows.filter((r) => r.passed).length;
    const s = { runs: rows.length, passes, passRate: wilson(passes, rows.length), errors: rows.filter((r) => r.error).length };
    for (const m of METRICS) {
      if (m.key === 'passed') continue;
      const v = values(rows, m.key);
      s[m.key] = { mean: mean(v), median: median(v), stdev: stdev(v), n: v.length };
    }
    summary[name] = s;
  }

  const ref = byArm[compareTo] || [];
  const comparisons = {};
  armNames.filter((n) => n !== compareTo).forEach((name, i) => {
    const rows = byArm[name];
    const c = {};
    METRICS.forEach((m, j) => {
      const ci = bootstrapDiff(values(ref, m.key), values(rows, m.key), { seed: 1000 + i * 31 + j });
      c[m.key] = { ...ci, outcome: judge(ci, m.lowerIsBetter) };
    });
    comparisons[name] = { ...c, verdict: verdict(c), headline: headline(c, rows.length) };
  });

  const perTask = (tasks || []).map((t) => ({
    id: t.id,
    arms: Object.fromEntries(armNames.map((n) => {
      const rows = byArm[n].filter((r) => r.task === t.id);
      return [n, {
        runs: rows.length,
        passes: rows.filter((r) => r.passed).length,
        costUsd: mean(values(rows, 'costUsd')),
        linesChanged: mean(values(rows, 'linesChanged')),
        durationMs: mean(values(rows, 'durationMs')),
      }];
    })),
  }));

  return { compareTo, arms: armNames, summary, comparisons, perTask, totalRuns: results.length };
}

/**
 * HURTS   = pass rate significantly worse.
 * PROVEN  = pass rate significantly better (correctness wins over efficiency; trade-offs show in the headline),
 *           or pass rate unchanged and at least one efficiency metric better with no significant regression.
 * MIXED   = some metric significantly better, some significantly worse (pass rate not worse).
 * INCONCLUSIVE = nothing is significant.
 */
export function verdict(c) {
  if (c.passed.outcome === 'worse') return 'HURTS';
  if (c.passed.outcome === 'better') return 'PROVEN';
  const outcomes = METRICS.map((m) => c[m.key].outcome);
  const better = outcomes.includes('better');
  const worse = outcomes.includes('worse');
  if (better && !worse) return 'PROVEN';
  if (better && worse) return 'MIXED';
  if (worse) return 'WORSE';
  return 'INCONCLUSIVE';
}

/** Short human headline, e.g. "−18% cost · +12 pts pass rate · 40 runs". */
export function headline(c, runs) {
  const parts = [];
  if (c.passed.outcome !== 'same' && c.passed.outcome !== 'unknown' && c.passed.diff != null) {
    const pts = Math.round(c.passed.diff * 100);
    parts.push(`${pts > 0 ? '+' : '−'}${Math.abs(pts)} pts pass rate`);
  }
  for (const key of ['costUsd', 'totalTokens', 'linesChanged', 'durationMs']) {
    const x = c[key];
    if ((x.outcome === 'better' || x.outcome === 'worse') && x.rel != null) {
      const pct = Math.round(x.rel * 100);
      const name = { costUsd: 'cost', totalTokens: 'tokens', linesChanged: 'code', durationMs: 'time' }[key];
      parts.push(`${pct > 0 ? '+' : '−'}${Math.abs(pct)}% ${name}`);
    }
  }
  if (!parts.length) parts.push('no significant effect');
  return `${parts.slice(0, 2).join(' · ')} · ${runs} runs`;
}
