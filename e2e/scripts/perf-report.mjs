import { execSync } from 'node:child_process'
import { hostname } from 'node:os'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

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
const slack = { ms: 10, MB: 2, kB: 5 }

const current = lines(new URL('current.jsonl', dir))
if (current.length === 0) {
  console.error(
    'perf report: no measure recorded, the perf pass measured nothing'
  )
  process.exit(1)
}
const measures = {}
for (const { name, value, unit } of current) measures[name] = { value, unit }

const stackDependent = new Set([
  'encrypted_first_read',
  'encrypted_first_page_read',
  'heap_encrypted'
])
const host = process.env.CI
  ? `ci:${process.env.RUNNER_NAME ?? hostname()}`
  : hostname()

const historyFile = new URL('history.jsonl', dir)
let commit = 'unknown'
try {
  commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
} catch {}
appendFileSync(
  historyFile,
  `${JSON.stringify({
    date: new Date().toISOString(),
    commit,
    host,
    measures: Object.fromEntries(
      Object.entries(measures).map(([n, m]) => [n, m.value])
    )
  })}\n`
)
const runs = lines(historyFile).filter(run => run.host === host)

const baselineFile = JSON.parse(
  readFileSync(new URL('../perf-baseline.json', import.meta.url), 'utf8')
)
const fmt = value =>
  value === undefined ? '-' : String(Math.round(value * 10) / 10)
const reference = (name, index) => {
  const before = runs
    .slice(Math.max(0, index - 5), index)
    .map(run => run.measures[name])
    .filter(v => v !== undefined)
  if (before.length >= 3) return median(before)
  return baselineFile.host === host ? baselineFile.measures[name] : undefined
}
const isWorse = (name, index, unit) => {
  const value = runs[index].measures[name]
  const ref = reference(name, index)
  return (
    value !== undefined &&
    ref !== undefined &&
    value > ref * (1 + tolerance) + (slack[unit] ?? 0)
  )
}
const now = runs.length - 1
const rows = []
let regressions = 0
for (const [name, { value, unit }] of Object.entries(measures).sort()) {
  const ref = reference(name, now)
  const isStackDependent = stackDependent.has(name)
  const isRegression =
    !isStackDependent &&
    now > 0 &&
    isWorse(name, now, unit) &&
    isWorse(name, now - 1, unit)
  if (isRegression) regressions += 1
  const delta = ref
    ? `${value >= ref ? '+' : ''}${(((value - ref) / ref) * 100).toFixed(0)} %`
    : '-'
  const note = isRegression
    ? ' REGRESSION'
    : isStackDependent
      ? ' (stack-dependent)'
      : isWorse(name, now, unit)
        ? ' (worse, once)'
        : ''
  rows.push([name + note, `${fmt(value)} ${unit}`, fmt(ref), delta])
}
const header = ['measure', 'now', 'reference', 'delta']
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
  `\n${regressions} regression(s) beyond ${tolerance * 100} % of the median of the last 5 runs of ${host} on two runs in a row (${runs.length} run(s) of this machine, commit ${commit})`
)
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [header, header.map(() => '---'), ...rows].map(
    row => `| ${row.join(' | ')} |`
  )
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Performance (${commit}, ${host})\n\n${md.join('\n')}\n\n${regressions} regression(s)\n`
  )
}
process.exit(regressions ? 1 : 0)
