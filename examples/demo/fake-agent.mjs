// SIMULATED agent for the offline demo. It does not call any model.
// With the "minimal-diff" skill installed it writes a short fix; without it, a long one,
// and on some runs a buggy one. Numbers it prints are made up, so the demo runs for free.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.cwd();
const hasSkill = fs.existsSync(path.join(dir, '.claude/skills/minimal-diff/SKILL.md'));
const runSeed = [...dir].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

const good = `// Turns "Hello World!" into "hello-world".
export function slugify(input) {
  return input.normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
`;
const verbose = `// Turns "Hello World!" into "hello-world".
// Utility helpers added for robustness.
function stripAccents(s) {
  // Decompose accented characters and remove combining marks.
  return s.normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '');
}

function collapse(s) {
  // Replace every run of non-alphanumeric characters with one dash.
  return s.replace(/[^a-z0-9]+/g, '-');
}

function trimDashes(s) {
  // Remove leading and trailing dashes.
  return s.replace(/^-+|-+$/g, '');
}

export function slugify(input) {
  if (typeof input !== 'string') {
    throw new TypeError('slugify expects a string');
  }
  const lowered = stripAccents(input).toLowerCase();
  return trimDashes(collapse(lowered));
}
`;
const buggy = `// Turns "Hello World!" into "hello-world".
export function slugify(input) {
  return input.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
`;
const failsThisRun = !hasSkill && runSeed % 3 === 0;
fs.writeFileSync(path.join(dir, 'src/slugify.js'), hasSkill ? good : failsThisRun ? buggy : verbose);
const tokensIn = hasSkill ? 9000 + (runSeed % 900) : 14000 + (runSeed % 2500);
const tokensOut = hasSkill ? 700 + (runSeed % 120) : 1900 + (runSeed % 400);
const cost = (tokensIn * 3 + tokensOut * 15) / 1e6;
console.log(JSON.stringify({ cost_usd: Number(cost.toFixed(4)), input_tokens: tokensIn, output_tokens: tokensOut, turns: hasSkill ? 3 : 6 }));
