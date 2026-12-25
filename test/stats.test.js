import test from 'node:test';
import assert from 'node:assert/strict';
import { mean, median, stdev, wilson, bootstrapDiff, judge } from '../dist/stats.js';

test('mean / median / stdev ignore non-numbers', () => {
  assert.equal(mean([1, 2, 3, null, NaN]), 2);
  assert.equal(median([5, 1, 3, 2]), 2.5);
  assert.equal(mean([]), null);
  assert.ok(Math.abs(stdev([2, 4, 4, 4, 5, 5, 7, 9]) - 2.138) < 0.001);
});

test('wilson interval matches reference values', () => {
  const w = wilson(8, 10);
  assert.ok(Math.abs(w.lo - 0.4902) < 0.001, `lo=${w.lo}`);
  assert.ok(Math.abs(w.hi - 0.9433) < 0.001, `hi=${w.hi}`);
  assert.deepEqual(wilson(0, 0), { p: null, lo: null, hi: null });
  assert.equal(wilson(10, 10).hi, 1);
});

test('bootstrap is deterministic and detects a clear effect', () => {
  const a = [10, 11, 9, 10, 12, 10, 11, 9];
  const b = [5, 6, 5, 4, 6, 5, 5, 6];
  const x = bootstrapDiff(a, b, { seed: 1 });
  const y = bootstrapDiff(a, b, { seed: 1 });
  assert.deepEqual(x, y);
  assert.ok(x.hi < 0);
  assert.equal(judge(x, true), 'better');
  assert.equal(judge(x, false), 'worse');
  assert.ok(Math.abs(x.rel - (-0.4824)) < 0.01);
});

test('bootstrap on identical noise is not significant', () => {
  const a = [1, 5, 3, 8, 2, 7, 4, 6];
  const x = bootstrapDiff(a, [...a].reverse(), { seed: 3 });
  assert.equal(judge(x, true), 'same');
});

test('bootstrap with empty arm returns nulls', () => {
  assert.equal(bootstrapDiff([], [1]).diff, null);
  assert.equal(judge(bootstrapDiff([], [1]), true), 'unknown');
});

test('fewer than 3 runs per side is never significant', () => {
  const x = bootstrapDiff([10], [1], { seed: 2 });
  assert.equal(judge(x, true), 'unknown');
  assert.equal(judge(bootstrapDiff([10, 10, 10], [1, 1, 1]), true), 'better');
});
