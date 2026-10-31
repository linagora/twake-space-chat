// Reads .e2e/perf/current.jsonl (tests/perfRecord.ts), appends the run to
// .e2e/perf/history.jsonl, prints each measure against perf-baseline.json and
// the median of the last 5 runs, and exits 1 on a regression: a measure worse
// than its baseline by more than PERF_TOLERANCE (default 25 %). Every measure
// is "lower is better". Writes the table to $GITHUB_STEP_SUMMARY when set.
import { execSync } from 'node:child_process'
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync
} from 'node:fs'

const dir = new URL('../.e2e/perf/', import.meta.url)
const lines = file =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line))
    : []
const median = xs => {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : undefined
}
const tolerance = Number(process.env.PERF_TOLERANCE ?? 25) / 100
// Noise floor per unit: a 3 ms long task is not a regression of 300 %
const slack = { ms: 10, MB: 2, kB: 5 }

const current = lines(new URL('current.jsonl', dir))
if (current.length === 0) {
  console.error(
    'perf report: no measure recorded, the perf pass measured nothing'
  )
  process.exit(1)
}
// A measure taken twice in the pass (a retry): the last one
const measures = {}
for (const { name, value, unit } of current) measures[name] = { value, unit }

const historyFile = new URL('history.jsonl', dir)
const previous = lines(historyFile).slice(-5)
let commit = 'unknown'
try {
  commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
} catch {}
appendFileSync(
  historyFile,
  `${JSON.stringify({
    date: new Date().toISOString(),
    commit,
    measures: Object.fromEntries(
      Object.entries(measures).map(([n, m]) => [n, m.value])
    )
  })}\n`
)

const baseline = JSON.parse(
  readFileSync(new URL('../perf-baseline.json', import.meta.url), 'utf8')
).measures
const fmt = value =>
  value === undefined ? '-' : String(Math.round(value * 10) / 10)
const rows = []
let regressions = 0
for (const [name, { value, unit }] of Object.entries(measures).sort()) {
  const base = baseline[name]
  const last5 = median(
    previous.map(run => run.measures[name]).filter(v => v !== undefined)
  )
  const isRegression =
    base !== undefined && value > base * (1 + tolerance) + (slack[unit] ?? 0)
  if (isRegression) regressions += 1
  const delta = base
    ? `${value >= base ? '+' : ''}${(((value - base) / base) * 100).toFixed(0)} %`
    : '-'
  rows.push([
    name + (isRegression ? ' REGRESSION' : ''),
    `${fmt(value)} ${unit}`,
    fmt(base),
    fmt(last5),
    delta
  ])
}
const header = ['measure', 'now', 'baseline', 'last-5 median', 'delta']
const table = [header, ...rows]
const widths = header.map((_, i) =>
  Math.max(...table.map(row => row[i].length))
)
console.log(
  table
    .map(row => row.map((cell, i) => cell.padEnd(widths[i])).join('  '))
    .join('\n')
)
console.log(
  regressions
    ? `\n${regressions} regression(s) beyond ${tolerance * 100} % of the baseline`
    : `\nno regression (tolerance ${tolerance * 100} %, commit ${commit})`
)
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [header, header.map(() => '---'), ...rows].map(
    row => `| ${row.join(' | ')} |`
  )
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Performance (${commit})\n\n${md.join('\n')}\n\n${regressions} regression(s)\n`
  )
}
process.exit(regressions ? 1 : 0)
