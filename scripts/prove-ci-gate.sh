#!/usr/bin/env bash
# prove-ci-gate.sh — Statistical non-regression CI gate for agent skills & CLAUDE.md
#
# Runs a prove-it A/B benchmark (or inspects an existing output folder), publishes
# report.md to $GITHUB_STEP_SUMMARY when running in GitHub Actions, and fails the
# build with exit code 1 if any candidate arm produces a HURTS or WORSE verdict.

set -euo pipefail

CONFIG="prove-it.config.json"
OUT_DIR=".prove-it/ci-run"
SKIP_RUN=0
REQUIRE_PROVEN=0
EXTRA_ARGS=()

usage() {
  cat <<'EOF'
Usage: ./scripts/prove-ci-gate.sh [options] [-- <extra prove-it run flags>]

Options:
  -c, --config <file>   Path to prove-it config (default: prove-it.config.json)
  -o, --out <dir>       Artifact output directory (default: .prove-it/ci-run)
      --skip-run        Evaluate existing <dir>/summary.json without running prove-it
      --require-proven  Strict gate: require every candidate arm to reach PROVEN
  -h, --help            Show this help text
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -c|--config) CONFIG="$2"; shift 2 ;;
    -o|--out) OUT_DIR="$2"; shift 2 ;;
    --skip-run) SKIP_RUN=1; shift ;;
    --require-proven) REQUIRE_PROVEN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    --) shift; EXTRA_ARGS=("$@"); break ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ "$SKIP_RUN" -eq 0 ]]; then
  if [[ -f "${REPO_ROOT}/bin/prove-it.js" ]]; then
    PROVE_IT_CMD=(node "${REPO_ROOT}/bin/prove-it.js")
  else
    PROVE_IT_CMD=(npx prove-it)
  fi
  echo "==> Running prove-it benchmark (config=${CONFIG}, out=${OUT_DIR})"
  "${PROVE_IT_CMD[@]}" run -c "$CONFIG" --out "$OUT_DIR" "${EXTRA_ARGS[@]}"
fi

SUMMARY_JSON="${OUT_DIR}/summary.json"
REPORT_MD="${OUT_DIR}/report.md"

if [[ ! -f "$SUMMARY_JSON" ]]; then
  echo "ERROR: Missing summary.json at ${SUMMARY_JSON}" >&2
  exit 1
fi

if [[ -n "${GITHUB_STEP_SUMMARY:-}" && -f "$REPORT_MD" ]]; then
  {
    echo "## prove-it Statistical Benchmark Gate"
    cat "$REPORT_MD"
  } >> "$GITHUB_STEP_SUMMARY"
fi

echo "==> Evaluating statistical verdicts in ${SUMMARY_JSON}"
node - "$SUMMARY_JSON" "$REQUIRE_PROVEN" <<'NODE'
const fs = require('node:fs');
const [summaryPath, requireProvenFlag] = process.argv.slice(2);
const requireProven = requireProvenFlag === '1';
const payload = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
const comparisons = (payload.analysis && payload.analysis.comparisons) || {};
const entries = Object.entries(comparisons);

if (entries.length === 0) {
  console.error('ERROR: summary.json contains no candidate arm comparisons.');
  process.exit(1);
}

let failed = false;
for (const [arm, cmp] of entries) {
  console.log(`  [${cmp.verdict}] ${arm} vs ${payload.analysis.compareTo}: ${cmp.headline}`);
  if (cmp.verdict === 'HURTS' || cmp.verdict === 'WORSE') {
    console.error(`  FAIL: Arm "${arm}" regressed with verdict ${cmp.verdict}.`);
    failed = true;
  } else if (requireProven && cmp.verdict !== 'PROVEN') {
    console.error(`  FAIL: Arm "${arm}" verdict is ${cmp.verdict} (--require-proven active).`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log('==> Gate PASSED: no statistically significant regressions detected.');
NODE
