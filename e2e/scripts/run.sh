#!/usr/bin/env bash
# The one entry point of an e2e run (DECISION.md D540): the requested tests,
# then ALWAYS the perf tests alone on the machine (one worker, after the
# others so that nothing disturbs the measures), then the report.
#   scripts/run.sh [files / options of `e2e run`]
# Fails when either run failed or the report finds a regression.
cd "$(dirname "$0")/.."

status=0
rm -f .e2e/perf/current.jsonl
if [ "$*" = "--tag perf" ]; then
  # The selection is the perf pass: run it once, measured
  PERF_RECORD=1 npx e2e run --tag perf --workers 1 || status=1
else
  npx e2e run "$@" || status=1
  # The perf pass replaces .e2e/results: the traces of a failure are kept
  rm -rf .e2e/results-tests
  [ -d .e2e/results ] && cp -R .e2e/results .e2e/results-tests
  PERF_RECORD=1 npx e2e run --tag perf --workers 1 || status=1
fi
node scripts/perf-report.mjs || status=1
exit $status
