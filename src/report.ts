import fs from 'node:fs';
import path from 'node:path';
import {
  METRICS,
  type ArmSummary,
  type ExperimentAnalysis,
  type MetricComparison,
  type MetricFormat,
  type MetricKey,
  type MetricSpec,
  type RunRecord,
  type VerdictKind,
} from './analyze.js';
import type { OutcomeJudgment } from './stats.js';
import { escapeHtml as h } from './util.js';

export interface ArmMeta {
  name: string;
  type: string;
  source: string | null;
}

export interface ExperimentMeta {
  agent: string;
  model?: string | null;
  tasks: number;
  runsPerArm: number;
  arms?: ArmMeta[];
  date: string;
  version?: number;
}

export interface WrittenReports {
  md: string;
  badges: Record<string, string>;
}

export function fmt(v: number | null | undefined, kind: MetricFormat | string): string {
  if (v == null || Number.isNaN(v)) return '—';
  switch (kind) {
    case 'pct':
      return `${(v * 100).toFixed(0)}%`;
    case 'usd':
      return `$${v.toFixed(v < 1 ? 3 : 2)}`;
    case 'int':
      return Math.round(v).toLocaleString('en-US');
    case 'ms':
      return v >= 60000 ? `${(v / 60000).toFixed(1)}m` : `${(v / 1000).toFixed(1)}s`;
    default:
      return String(v);
  }
}

function fmtDelta(c: MetricComparison, m: MetricSpec): string {
  if (c.diff == null || c.lo == null || c.hi == null) return '—';
  if (m.key === 'passed') {
    const s = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(0)}`;
    return `${s(c.diff)} pts [${s(c.lo)}, ${s(c.hi)}]`;
  }
  const rel = c.rel != null ? `${c.rel >= 0 ? '+' : '−'}${Math.abs(c.rel * 100).toFixed(0)}%` : fmt(c.diff, m.fmt);
  return `${rel} [${fmtSigned(c.lo, m.fmt)}, ${fmtSigned(c.hi, m.fmt)}]`;
}

function fmtSigned(v: number, kind: MetricFormat): string {
  return (v >= 0 ? '+' : '−') + fmt(Math.abs(v), kind);
}

const VERDICT_COLOR: Record<VerdictKind, string> = {
  PROVEN: '#16a34a',
  MIXED: '#d97706',
  INCONCLUSIVE: '#6b7280',
  WORSE: '#dc2626',
  HURTS: '#dc2626',
};

const VERDICT_TEXT: Record<VerdictKind, string> = {
  PROVEN: 'Measurably better, with no significant regression.',
  MIXED: 'Better on some metrics, worse on others.',
  INCONCLUSIVE: 'No difference that survives the 95% confidence interval. Add runs or tasks.',
  WORSE: 'Measurably worse on at least one metric.',
  HURTS: 'Pass rate is significantly lower. This makes your agent worse.',
};

function armValue(summary: ArmSummary, m: MetricSpec): string {
  if (m.key === 'passed') {
    const p = summary.passRate;
    return p.p == null ? '—' : `${fmt(p.p, 'pct')} <span class="ci">[${fmt(p.lo, 'pct')}–${fmt(p.hi, 'pct')}]</span>`;
  }
  return fmt(summary[m.key].mean, m.fmt);
}

function plainArmValue(summary: ArmSummary, metric: MetricSpec): string {
  return armValue(summary, metric).replace(/<[^>]+>/g, '');
}

/** A self-contained PR comment, without local paths or links to generated files. */
export function renderMarkdownSummary({ arms, summary, comparisons, compareTo }: ExperimentAnalysis): string {
  const label = (name: string) => h(name).replace(/[\r\n]+/g, ' ')
    .replace(/[\\|`*_[\]~@]/g, ch => `&#${ch.charCodeAt(0)};`);
  const badges: Record<VerdictKind, string> = {
    PROVEN: '🟢', MIXED: '🟡', INCONCLUSIVE: '⚪', WORSE: '🔴', HURTS: '🔴',
  };
  const pass = METRICS.find(m => m.key === 'passed')!;
  const lines = [
    `### prove-it · changes vs ${label(compareTo)}`,
    '',
    '| Arm | Pass rate (95% Wilson CI) | Δ pass rate (95% bootstrap CI) | Δ cost per run (95% bootstrap CI) |',
    '| --- | ---: | ---: | ---: |',
  ];
  const verdicts: string[] = [];
  for (const name of arms) {
    const rate = plainArmValue(summary[name], pass);
    const comparison = name === compareTo ? undefined : comparisons[name];
    const delta = comparison ? fmtDelta(comparison.passed, pass) : '—';
    const cost = comparison?.costUsd;
    const change = cost?.diff != null && cost.lo != null && cost.hi != null
      ? `${fmtSigned(cost.diff, 'usd')} [${fmtSigned(cost.lo, 'usd')}, ${fmtSigned(cost.hi, 'usd')}]` : '—';
    lines.push(`| ${label(name)} | ${rate} | ${delta} | ${change} |`);
    if (comparison) {
      const { verdict, headline } = comparison;
      verdicts.push(`- **${label(name)}** vs **${label(compareTo)}** · ${badges[verdict]} **${verdict}** — ${headline}`);
    }
  }
  return [...lines, '', ...verdicts].join('\n');
}

export function renderMarkdown(analysis: ExperimentAnalysis, meta: ExperimentMeta): string {
  const { arms, summary, comparisons, compareTo } = analysis;
  const lines: string[] = [];
  lines.push(`# prove-it report`, '');
  lines.push(
    `Agent: \`${meta.agent}\`${meta.model ? ` (${meta.model})` : ''} · ${meta.tasks} tasks × ${meta.runsPerArm} runs × ${arms.length} arms = ${analysis.totalRuns} runs · ${meta.date}`,
    '',
  );
  for (const [name, c] of Object.entries(comparisons)) {
    lines.push(`**${name}** vs **${compareTo}**: **${c.verdict}** — ${c.headline}`, '');
  }
  lines.push(`| Metric | ${arms.map((a) => `\`${a}\``).join(' | ')} |`);
  lines.push(`|---|${arms.map(() => '---').join('|')}|`);
  for (const m of METRICS) {
    lines.push(`| ${m.label} | ${arms.map((a) => plainArmValue(summary[a], m)).join(' | ')} |`);
  }
  lines.push('', `Δ vs \`${compareTo}\` (mean difference, 95% bootstrap CI):`, '');
  const others = arms.filter((a) => a !== compareTo);
  lines.push(`| Metric | ${others.map((a) => `\`${a}\``).join(' | ')} |`);
  lines.push(`|---|${others.map(() => '---').join('|')}|`);
  for (const m of METRICS) {
    lines.push(
      `| ${m.label} | ${others.map((a) => `${fmtDelta(comparisons[a][m.key], m)} ${icon(comparisons[a][m.key].outcome)}`).join(' | ')} |`,
    );
  }
  lines.push('', '✅ significantly better · ❌ significantly worse · ➖ not significant', '');
  return lines.join('\n');
}

function icon(o: OutcomeJudgment): string {
  return o === 'better' ? '✅' : o === 'worse' ? '❌' : '➖';
}

export function renderHtml(
  analysis: ExperimentAnalysis,
  meta: ExperimentMeta,
  results: ReadonlyArray<RunRecord>,
): string {
  const { arms, summary, comparisons, compareTo, perTask } = analysis;
  const maxOf = (key: MetricKey): number =>
    Math.max(1e-9, ...arms.map((a) => (key === 'passed' ? summary[a].passRate.p || 0 : summary[a][key].mean || 0)));
  const bars = METRICS.map((m) => {
    const max = maxOf(m.key);
    const rows = arms
      .map((a) => {
        const v = m.key === 'passed' ? summary[a].passRate.p : summary[a][m.key].mean;
        const w = v == null ? 0 : Math.max(1, (v / max) * 100);
        return `<div class="bar-row"><span class="bar-label">${h(a)}</span><div class="bar-track"><div class="bar ${a === compareTo ? 'ref' : ''}" style="width:${w.toFixed(1)}%"></div></div><span class="bar-val">${m.key === 'passed' ? fmt(v, 'pct') : fmt(v, m.fmt)}</span></div>`;
      })
      .join('');
    return `<div class="chart"><h3>${h(m.label)} <small>${m.lowerIsBetter ? 'lower is better' : 'higher is better'}</small></h3>${rows}</div>`;
  }).join('');

  const cards = Object.entries(comparisons)
    .map(
      ([name, c]) => `
    <div class="card" style="border-color:${VERDICT_COLOR[c.verdict]}">
      <div class="verdict" style="background:${VERDICT_COLOR[c.verdict]}">${c.verdict}</div>
      <h2>${h(name)} <small>vs ${h(compareTo)}</small></h2>
      <p class="headline">${h(c.headline)}</p>
      <p class="muted">${VERDICT_TEXT[c.verdict]}</p>
    </div>`,
    )
    .join('');

  const others = arms.filter((a) => a !== compareTo);
  const deltaRows = METRICS.map(
    (m) =>
      `<tr><td>${h(m.label)}</td>${others
        .map((a) => {
          const c = comparisons[a][m.key];
          return `<td class="${c.outcome}">${h(fmtDelta(c, m))}</td>`;
        })
        .join('')}</tr>`,
  ).join('');

  const armRows = METRICS.map(
    (m) => `<tr><td>${h(m.label)}</td>${arms.map((a) => `<td>${armValue(summary[a], m)}</td>`).join('')}</tr>`,
  ).join('');

  const taskRows = perTask
    .map(
      (t) =>
        `<tr><td><code>${h(t.id)}</code></td>${arms
          .map((a) => {
            const x = t.arms[a];
            return `<td>${x.passes}/${x.runs} pass · ${fmt(x.costUsd, 'usd')} · ${fmt(x.linesChanged, 'int')} lines</td>`;
          })
          .join('')}</tr>`,
    )
    .join('');

  const runRows = results
    .map(
      (r) =>
        `<tr class="${r.passed ? 'pass' : 'fail'}"><td><code>${h(r.task)}</code></td><td>${h(r.arm)}</td><td>${r.run}</td><td>${r.passed ? 'PASS' : r.error ? 'ERROR' : 'FAIL'}</td><td>${fmt(r.costUsd, 'usd')}</td><td>${fmt(r.totalTokens, 'int')}</td><td>${fmt(r.linesChanged, 'int')}</td><td>${fmt(r.durationMs, 'ms')}</td><td>${r.patch ? `<details><summary>diff</summary><pre>${h(r.patch.slice(0, 6000))}</pre></details>` : ''}${r.error ? `<details><summary>error</summary><pre>${h(r.error)}</pre></details>` : ''}${r.verifyOutput ? `<details><summary>verify</summary><pre>${h(r.verifyOutput)}</pre></details>` : ''}</td></tr>`,
    )
    .join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>prove-it report</title>
<style>
:root{--bg:#0b0d10;--fg:#e8eaed;--muted:#9aa0a6;--line:#23272e;--card:#12151a;--acc:#7c9cff}
@media (prefers-color-scheme: light){:root{--bg:#fafafa;--fg:#111;--muted:#5f6368;--line:#e3e3e3;--card:#fff;--acc:#3557e0}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:1100px;margin:0 auto;padding:32px 20px 80px}h1{font-size:28px;margin:0 0 4px}h2{margin:0 0 6px;font-size:20px}h3{font-size:14px;margin:0 0 10px}
small,.muted{color:var(--muted);font-weight:400}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;margin:24px 0}
.card{background:var(--card);border:1px solid var(--line);border-left-width:5px;border-radius:12px;padding:18px;position:relative}
.verdict{display:inline-block;color:#fff;font-weight:700;font-size:12px;letter-spacing:.08em;padding:3px 9px;border-radius:999px;margin-bottom:10px}
.headline{font-size:18px;font-weight:600;margin:6px 0}
table{width:100%;border-collapse:collapse;margin:12px 0 28px;background:var(--card);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top;font-variant-numeric:tabular-nums}th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
td.better{color:#22c55e;font-weight:600}td.worse{color:#ef4444;font-weight:600}.ci{color:var(--muted);font-size:12px}
.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin:12px 0 28px}
.chart{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px}
.bar-row{display:grid;grid-template-columns:110px 1fr 70px;gap:8px;align-items:center;margin:6px 0;font-size:13px}
.bar-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bar-track{background:var(--line);height:10px;border-radius:5px}
.bar{height:10px;border-radius:5px;background:var(--acc)}.bar.ref{background:var(--muted)}.bar-val{text-align:right;font-variant-numeric:tabular-nums}
tr.fail td:nth-child(4){color:#ef4444;font-weight:600}tr.pass td:nth-child(4){color:#22c55e;font-weight:600}
pre{white-space:pre-wrap;max-height:360px;overflow:auto;font-size:12px;background:var(--bg);padding:10px;border-radius:8px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px}footer{color:var(--muted);font-size:13px;margin-top:30px}
</style></head><body><main>
<h1>prove-it report</h1>
<div class="muted">Agent <code>${h(meta.agent)}</code>${meta.model ? ` · model <code>${h(meta.model)}</code>` : ''} · ${meta.tasks} tasks × ${meta.runsPerArm} runs × ${arms.length} arms = <b>${analysis.totalRuns} runs</b> · ${h(meta.date)}</div>
<div class="cards">${cards}</div>
<h2>Δ vs <code>${h(compareTo)}</code></h2><p class="muted">Mean difference with 95% bootstrap confidence interval. Green/red only when the whole interval is on one side of zero.</p>
<table><thead><tr><th>Metric</th>${others.map((a) => `<th>${h(a)}</th>`).join('')}</tr></thead><tbody>${deltaRows}</tbody></table>
<h2>Per arm</h2><div class="charts">${bars}</div>
<table><thead><tr><th>Metric</th>${arms.map((a) => `<th>${h(a)}</th>`).join('')}</tr></thead><tbody>${armRows}</tbody></table>
<h2>Per task</h2><table><thead><tr><th>Task</th>${arms.map((a) => `<th>${h(a)}</th>`).join('')}</tr></thead><tbody>${taskRows}</tbody></table>
<h2>All runs</h2><table><thead><tr><th>Task</th><th>Arm</th><th>#</th><th>Result</th><th>Cost</th><th>Tokens</th><th>Lines</th><th>Time</th><th></th></tr></thead><tbody>${runRows}</tbody></table>
<footer>Generated by <a href="https://github.com/kim40404/prove-it">prove-it</a>. Reproduce with <code>npx prove-it run</code> using the same config.</footer>
</main></body></html>`;
}

/** Shields-style SVG badge. */
export function renderBadge(label: string, message: string, color: string): string {
  const w = (s: string) => Math.round(s.length * 6.6 + 12);
  const lw = w(label);
  const mw = w(message);
  const tw = lw + mw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="20" role="img" aria-label="${h(label)}: ${h(message)}"><title>${h(label)}: ${h(message)}</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${tw}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${mw}" height="20" fill="${color}"/><rect width="${tw}" height="20" fill="url(#s)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14">${h(label)}</text><text x="${lw + mw / 2}" y="14">${h(message)}</text></g></svg>`;
}

export function writeReports(
  outDir: string,
  analysis: ExperimentAnalysis,
  meta: ExperimentMeta,
  results: ReadonlyArray<RunRecord>,
): WrittenReports {
  const md = renderMarkdown(analysis, meta);
  fs.writeFileSync(path.join(outDir, 'report.md'), md);
  fs.writeFileSync(path.join(outDir, 'report.html'), renderHtml(analysis, meta, results));
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ meta, analysis }, null, 2));
  const badges: Record<string, string> = {};
  for (const [name, c] of Object.entries(analysis.comparisons)) {
    const file = path.join(outDir, `badge-${name.replace(/[^a-z0-9_-]+/gi, '-')}.svg`);
    const runs = c.headline.match(/(\d+) runs$/)?.[1] || '0';
    const msg = c.verdict === 'PROVEN' ? c.headline : `${c.verdict.toLowerCase()} · ${runs} runs`;
    fs.writeFileSync(file, renderBadge('prove-it', msg, VERDICT_COLOR[c.verdict]));
    badges[name] = file;
  }
  return { md, badges };
}

/** Alias for programmatic TypeScript API ergonomics. */
export const generateReports = writeReports;
