/** Small, dependency-free statistics used by prove-it. All randomness is seeded so reports are reproducible. */

export function mean(xs) {
  const v = xs.filter(isNum);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function median(xs) {
  const v = xs.filter(isNum).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function stdev(xs) {
  const v = xs.filter(isNum);
  if (v.length < 2) return 0;
  const m = mean(v);
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
}

/** Wilson score interval for a proportion (95% by default). */
export function wilson(successes, n, z = 1.959964) {
  if (!n) return { p: null, lo: null, hi: null };
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { p, lo: successes === 0 ? 0 : Math.max(0, center - half), hi: successes === n ? 1 : Math.min(1, center + half) };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Percentile bootstrap CI for mean(b) - mean(a).
 * Returns { diff, lo, hi, rel } where rel is diff / mean(a) (null if mean(a) is 0).
 */
export function bootstrapDiff(a, b, { iters = 4000, seed = 1337, alpha = 0.05 } = {}) {
  const A = a.filter(isNum), B = b.filter(isNum);
  if (!A.length || !B.length) return { diff: null, lo: null, hi: null, rel: null, n: [A.length, B.length] };
  const ma = mean(A), mb = mean(B);
  const rnd = mulberry32(seed);
  const diffs = new Float64Array(iters);
  for (let i = 0; i < iters; i++) {
    let sa = 0, sb = 0;
    for (let j = 0; j < A.length; j++) sa += A[(rnd() * A.length) | 0];
    for (let j = 0; j < B.length; j++) sb += B[(rnd() * B.length) | 0];
    diffs[i] = sb / B.length - sa / A.length;
  }
  diffs.sort();
  const lo = diffs[Math.floor((alpha / 2) * iters)];
  const hi = diffs[Math.min(iters - 1, Math.ceil((1 - alpha / 2) * iters) - 1)];
  return { diff: mb - ma, lo, hi, rel: ma ? (mb - ma) / Math.abs(ma) : null, n: [A.length, B.length] };
}

/** Fewer runs than this per arm are never called significant: a bootstrap of 1–2 values is meaningless. */
export const MIN_N = 3;

/** Is the CI entirely on one side of 0? returns 'better' | 'worse' | 'same' given which direction is good. */
export function judge(ci, lowerIsBetter) {
  if (ci.lo == null || ci.hi == null) return 'unknown';
  if (ci.n && Math.min(...ci.n) < MIN_N) return 'unknown';
  if (ci.lo === 0 && ci.hi === 0) return 'same';
  if (ci.hi < 0) return lowerIsBetter ? 'better' : 'worse';
  if (ci.lo > 0) return lowerIsBetter ? 'worse' : 'better';
  return 'same';
}

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
