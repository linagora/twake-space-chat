/* eslint-disable no-console -- a script run by hand reports on the console */
// The report of a perf bench: results/<level>.jsonl (bench.mjs) and
// results/<level>.load.json (load.mjs) → results/report.md, one row per user
// action and one column group per load level, against the thresholds of a
// twake-hotspot run (mean ≤ 500 ms, p99 ≤ 2 s).
//   node scripts/perf-bench/report.mjs [dir] [--no-write]
//   node scripts/perf-bench/report.mjs <before> <after> [--no-write]   # before → after, per action and level
// A row measured while the machine load (1 min) was above BENCH_MAX_LOAD
// (default 12, the guard of bench.mjs) is flagged, never dropped.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { mean, quantile } from './lib.mjs'

const NO_WRITE = process.argv.includes('--no-write')
const dirs = process.argv.slice(2).filter(value => !value.startsWith('--'))
const DIR = dirs.at(-1) ?? new URL('./results', import.meta.url).pathname
const MEAN_MAX = 500
const P99_MAX = 2000
const MAX_LOAD = Number(process.env.BENCH_MAX_LOAD ?? 12)

/** Reads a result folder: { levels, rows, loads }. */
function read(dir) {
  const levels = readdirSync(dir)
    // reference-suite.jsonl is the output of the perf e2e suite, not a level
    .filter(name => name.endsWith('.jsonl') && name !== 'reference-suite.jsonl')
    .map(name => name.replace('.jsonl', ''))
    .sort((a, b) =>
      a === 'idle'
        ? -1
        : b === 'idle'
          ? 1
          : a.localeCompare(b, 'en', { numeric: true })
    )
  const rows = new Map()
  const loads = {}
  const flagged = {}
  for (const level of levels) {
    const loadFile = join(dir, `${level}.load.json`)
    if (existsSync(loadFile))
      loads[level] = JSON.parse(
        readFileSync(loadFile, 'utf8').trim().split('\n').at(-1)
      )
    flagged[level] = 0
    for (const line of readFileSync(join(dir, `${level}.jsonl`), 'utf8')
      .trim()
      .split('\n')) {
      const entry = JSON.parse(line)
      if (entry.resetFailed) continue // the reset of a run, not an action
      const key = `${entry.group}\u0000${entry.name}`
      const row = rows.get(key) ?? {
        group: entry.group,
        name: entry.name,
        unit: entry.unit,
        levels: {}
      }
      const cell = (row.levels[level] ??= {
        times: [],
        longTasks: [],
        failures: 0,
        load1: [],
        busy: 0
      })
      if (entry.excluded) row.excluded = entry.excluded
      else if (entry.failed) {
        cell.failures += 1
        cell.error = entry.error ?? 'timed out'
      } else {
        cell.times.push(entry.ms)
        cell.longTasks.push(entry.longTasksMs ?? 0)
      }
      cell.load1.push(entry.load1)
      if (entry.load1 > MAX_LOAD) {
        cell.busy += 1
        flagged[level] += 1
      }
      rows.set(key, row)
    }
  }
  return { levels, rows, loads, flagged }
}

const ms = value =>
  value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${Math.round(value)} ms`

if (dirs.length === 2) {
  compare(read(dirs[0]), read(dirs[1]))
  process.exit(0)
}
const { levels, rows, loads, flagged } = read(DIR)

const flag = (value, max) => (value > max ? `**${ms(value)}** ❌` : ms(value))

const out = ['# Performance bench, per user action', '']
out.push(
  `Thresholds: mean ≤ ${MEAN_MAX} ms, p99 ≤ ${P99_MAX / 1000} s (with fewer than 100 calls the p99 is the slowest call).`,
  ''
)
out.push(
  '## Load of each level',
  '',
  '| Level | Accounts | Wanted | Delivered | Valid | Machine load (1 min) | Rows above the load guard (> ' +
    MAX_LOAD +
    ') |',
  '| --- | --- | --- | --- | --- | --- | --- |'
)
for (const level of levels) {
  const load = loads[level]
  const machine = mean(
    [...rows.values()].flatMap(row => row.levels[level]?.load1 ?? [])
  ).toFixed(1)
  out.push(
    load
      ? `| ${level} | ${load.users} | ${load.wantedRate} actions/s | ${load.deliveredRate} actions/s | ${load.valid ? 'yes' : '**no**'} | ${machine} | ${flagged[level]} |`
      : `| ${level} | – | none | – | – | ${machine} | ${flagged[level]} |`
  )
}
for (const level of levels) {
  const load = loads[level]
  if (!load) continue
  out.push(
    '',
    `### Server side of « ${level} » (the calls of the load accounts)`,
    '',
    '| Action | Calls | Mean | p99 | Failures |',
    '| --- | --- | --- | --- | --- |'
  )
  for (const [name, action] of Object.entries(load.actions))
    out.push(
      `| ${name} | ${action.calls} | ${flag(action.meanMs, MEAN_MAX)} | ${flag(action.p99Ms, P99_MAX)} | ${action.failures} |`
    )
}

let group
const excluded = []
for (const row of [...rows.values()]) {
  if (row.excluded) {
    excluded.push(row)
    continue
  }
  if (row.group !== group) {
    group = row.group
    out.push(
      '',
      `## ${group}`,
      '',
      `| User action | ${levels.map(level => `${level}: calls | mean | p99 | long tasks | failures`).join(' | ')} |`
    )
    out.push(
      `| --- | ${levels.map(() => '--- | --- | --- | --- | ---').join(' | ')} |`
    )
  }
  const cells = levels.map(level => {
    const cell = row.levels[level]
    if (!cell) return '– | – | – | – | –'
    if (cell.times.length === 0)
      return `0 | – | – | – | **${cell.failures}** (${(cell.error ?? '').slice(0, 60)})`
    if (row.unit)
      return `${cell.times.length} | ${Math.round(mean(cell.times))} ${row.unit} | – | – | 0`
    return [
      cell.busy
        ? `${cell.times.length} (⚠ ${cell.busy} under load)`
        : cell.times.length,
      flag(mean(cell.times), MEAN_MAX),
      flag(quantile(cell.times, 0.99), P99_MAX),
      ms(mean(cell.longTasks)),
      cell.failures ? `**${cell.failures}**` : 0
    ].join(' | ')
  })
  out.push(`| ${row.name} | ${cells.join(' | ')} |`)
}
if (excluded.length > 0) {
  out.push('', '## Not measured', '', '| User action | Why |', '| --- | --- |')
  for (const row of excluded)
    out.push(`| ${row.group}: ${row.name} | ${row.excluded} |`)
}
if (!NO_WRITE) writeFileSync(join(DIR, 'report.md'), `${out.join('\n')}\n`)
console.log(out.join('\n'))

/** The table before → after, per action and level. A change under 20 % or 30 ms is « unchanged ». */
function compare(before, after) {
  const levelsBoth = after.levels.filter(level => before.levels.includes(level))
  const stat = cell =>
    cell && cell.times.length
      ? {
          mean: mean(cell.times),
          p99: quantile(cell.times, 0.99),
          fails: cell.failures
        }
      : null
  const verdict = (a, b, unit) => {
    const diff = b - a
    const small =
      Math.abs(diff) < 0.2 * Math.abs(a) ||
      (unit !== 'MB' && Math.abs(diff) < 30)
    return small
      ? 'unchanged'
      : diff < 0
        ? `**${Math.round((-diff / a) * 100)} % faster**`
        : `**${Math.round((diff / a) * 100)} % slower**`
  }
  const lines = [
    '# Perf bench, before → after',
    '',
    `Unchanged: a difference under 20 % or 30 ms. Rows above the load guard (> ${MAX_LOAD}): ${levelsBoth.map(level => `${level} ${before.flagged[level]} before, ${after.flagged[level]} after`).join('; ')}.`
  ]
  let group
  for (const row of after.rows.values()) {
    const old = before.rows.get(`${row.group}\u0000${row.name}`)
    if (row.excluded || !old) continue
    if (row.group !== group) {
      group = row.group
      lines.push(
        '',
        `## ${group}`,
        '',
        `| User action | ${levelsBoth.map(level => `${level}: mean | p99 | failures`).join(' | ')} |`,
        `| --- | ${levelsBoth.map(() => '--- | --- | ---').join(' | ')} |`
      )
    }
    const cells = levelsBoth.map(level => {
      const x = stat(old.levels[level])
      const y = stat(row.levels[level])
      if (!x || !y)
        return `${x ? 'ok' : '–'} → ${y ? 'ok' : '–'} | – | ${old.levels[level]?.failures ?? '–'} → ${row.levels[level]?.failures ?? '–'}`
      const fmt = value =>
        row.unit ? `${Math.round(value)} ${row.unit}` : ms(value)
      return `${fmt(x.mean)} → ${fmt(y.mean)} (${verdict(x.mean, y.mean, row.unit)}) | ${row.unit ? '–' : `${ms(x.p99)} → ${ms(y.p99)} (${verdict(x.p99, y.p99)})`} | ${x.fails} → ${y.fails}`
    })
    lines.push(`| ${row.name} | ${cells.join(' | ')} |`)
  }
  if (!NO_WRITE)
    writeFileSync(join(dirs[1], 'compare.md'), `${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
}
