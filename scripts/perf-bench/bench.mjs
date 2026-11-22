/* eslint-disable no-console -- a script run by hand reports on the console */
// Runs every scenario of scenarios/*.mjs on the production image, signed in as
// `perf`, and appends one line per measured action to <out>/<level>.jsonl.
//
//   node scripts/perf-bench/bench.mjs --level idle [--runs 10] [--only 'Room list'] [--out dir] [--resume]
//
// --resume skips the scenarios already in <out>/<level>.jsonl (a pass that died).
// BENCH_MAX_LOAD (default 12): a scenario waits (5 min at most) while the load
// average of the machine is above it. BENCH_SCENARIO_TIMEOUT_MS (default 10 min)
// ends a scenario that hangs.
//
// A scenario is { group, name, skip?, runs?, prepare?(ctx), run(ctx), reset?(ctx) }:
// `run` returns the result of one `ctx.measure`, `skip` is the reason it
// cannot run on this stack (it is reported, never dropped in silence).
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync
} from 'node:fs'
import { homedir, loadavg } from 'node:os'
import { join } from 'node:path'

import {
  APP,
  VIEWPORT,
  chromium,
  measure,
  newPageLoad,
  openRoom,
  roomRow,
  settle,
  signIn
} from './lib.mjs'

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? fallback : process.argv[at + 1]
}
const LEVEL = arg('level', 'idle')
const RUNS = Number(arg('runs', 10))
const ONLY = new RegExp(arg('only', '.'), 'i')
const RESUME = process.argv.includes('--resume')
const MAX_LOAD = Number(process.env.BENCH_MAX_LOAD ?? 12)
const SCENARIO_TIMEOUT_MS = Number(
  process.env.BENCH_SCENARIO_TIMEOUT_MS ?? 600_000
)
const OUT = arg('out', new URL('./results', import.meta.url).pathname)
mkdirSync(OUT, { recursive: true })
const FILE = join(OUT, `${LEVEL}.jsonl`)
const write = line =>
  appendFileSync(
    FILE,
    `${JSON.stringify({ level: LEVEL, at: new Date().toISOString(), load1: loadavg()[0], ...line })}\n`
  )

// A pass that dies must say why (the last one left nothing in its log)
const log = message => console.log(`${new Date().toISOString()} ${message}`)
process.on('uncaughtException', error => {
  log(`uncaught exception: ${error?.stack ?? error}`)
  process.exit(1)
})
process.on('unhandledRejection', reason => {
  log(`unhandled rejection: ${reason?.stack ?? reason}`)
  process.exit(1)
})
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.on(signal, () => {
    log(`received ${signal}`)
    process.exit(128)
  })
process.on('exit', code => log(`bench exit, code ${code}`))

const done = new Set()
if (RESUME && existsSync(FILE))
  for (const line of readFileSync(FILE, 'utf8').trim().split('\n')) {
    if (!line) continue
    const row = JSON.parse(line)
    if (!row.resetFailed) done.add(`${row.group} ${row.name}`)
  }

const scenarios = []
const dir = new URL('./scenarios/', import.meta.url)
for (const file of readdirSync(dir)
  .filter(name => name.endsWith('.mjs'))
  .sort())
  scenarios.push(...(await import(new URL(file, dir))).scenarios)

const profile = mkdtempSync(join(homedir(), '.cache', 'twake-perf-bench-'))
const context = await chromium.launchPersistentContext(profile, {
  headless: !process.env.BENCH_HEADED,
  viewport: VIEWPORT,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream'
  ],
  permissions: ['clipboard-read', 'clipboard-write', 'notifications']
})
context.on('close', () => log('browser context closed'))
const page = context.pages()[0] ?? (await context.newPage())
await signIn(page)
await settle(page, 2000)

const ctx = {
  app: APP,
  page,
  context,
  measure: (act, done, options) => measure(page, act, done, options),
  measureOn: measure,
  openRoom: name => openRoom(page, name),
  roomRow: name => roomRow(page, name),
  newPageLoad: options => newPageLoad(page, options),
  settle: quietMs => settle(page, quietMs),
  /** A browser with no session, for the sign-in and the cold load. */
  fresh: async () => {
    const browser = await chromium.launch({
      headless: !process.env.BENCH_HEADED
    })
    const fresh = await browser.newContext({ viewport: VIEWPORT })
    return { page: await fresh.newPage(), close: () => browser.close() }
  }
}

/** Back to a known screen after a failure: no dialog, the room list. */
async function recover() {
  for (let i = 0; i < 3; i += 1)
    await page.keyboard.press('Escape').catch(() => {})
  await page.goto(`${APP}/`).catch(() => {})
  await page
    .waitForSelector('[data-testid="room-row"]', { timeout: 30_000 })
    .catch(() => {})
}

/** Waits while the machine is busier than `MAX_LOAD`, 5 min at most: the rows carry `load1` anyway. */
async function waitForQuiet(label) {
  const until = Date.now() + 300_000
  let said = false
  while (loadavg()[0] > MAX_LOAD && Date.now() < until) {
    if (!said)
      log(
        `load ${loadavg()[0].toFixed(1)} > ${MAX_LOAD}: waiting before ${label}`
      )
    said = true
    await new Promise(resolve => setTimeout(resolve, 10_000))
  }
}

/** The runs of one scenario; stops between two runs once `state.aborted`. Returns { times, failures }. */
async function runScenario(scenario, state) {
  const { group, name } = scenario
  try {
    await scenario.prepare?.(ctx)
    for (
      let run = 0;
      run < (scenario.runs ?? RUNS) && !state.aborted;
      run += 1
    ) {
      try {
        const result = await scenario.run(ctx, run)
        const isFailed = Boolean(result.timedOut)
        if (isFailed) state.failures += 1
        else state.times.push(result.ms)
        write({
          group,
          name,
          ms: Math.round(result.ms * 10) / 10,
          longTasksMs: Math.round(result.longTasksMs ?? 0),
          failed: isFailed,
          ...result.extra
        })
        // Other measures of the same action (the first image of a room opened…)
        for (const other of result.also ?? [])
          write({
            group,
            name: other.name,
            ms: Math.round(other.ms * 10) / 10,
            failed: other.ms < 0,
            unit: other.unit
          })
      } catch (error) {
        state.failures += 1
        write({ group, name, failed: true, error: String(error).slice(0, 300) })
        await recover()
        await scenario.prepare?.(ctx).catch(() => {})
        continue
      }
      // A reset that fails is not a failure of the measured run
      try {
        await scenario.reset?.(ctx, run)
      } catch (error) {
        write({
          group,
          name,
          resetFailed: true,
          error: String(error).slice(0, 300)
        })
        await recover()
        await scenario.prepare?.(ctx).catch(() => {})
      }
    }
  } catch (error) {
    write({
      group,
      name,
      failed: true,
      error: `prepare: ${String(error).slice(0, 300)}`
    })
    state.failures += 1
  }
}

for (const scenario of scenarios) {
  const { group, name } = scenario
  if (!ONLY.test(`${group} ${name}`)) continue
  if (done.has(`${group} ${name}`)) {
    console.log(`-- ${group} / ${name}: already in ${FILE}, resumed past`)
    continue
  }
  if (scenario.skip) {
    write({ group, name, excluded: scenario.skip })
    console.log(`-- ${group} / ${name}: excluded (${scenario.skip})`)
    continue
  }
  await waitForQuiet(`${group} / ${name}`)
  const state = { times: [], failures: 0, aborted: false }
  let timer
  const hung = new Promise(resolve => {
    timer = setTimeout(() => resolve('timeout'), SCENARIO_TIMEOUT_MS)
  })
  const outcome = await Promise.race([
    runScenario(scenario, state).then(() => 'done'),
    hung
  ])
  clearTimeout(timer)
  if (outcome === 'timeout') {
    state.aborted = true
    state.failures += 1
    write({
      group,
      name,
      failed: true,
      error: `scenario timeout after ${SCENARIO_TIMEOUT_MS / 1000} s`
    })
    log(`scenario timeout: ${group} / ${name}`)
  }
  const sorted = state.times.sort((a, b) => a - b)
  console.log(
    `${state.failures ? '!!' : 'ok'} ${group} / ${name}: n=${sorted.length} median ${Math.round(sorted[Math.floor(sorted.length / 2)] ?? -1)} ms max ${Math.round(sorted.at(-1) ?? -1)} ms failures ${state.failures}`
  )
  await recover()
}

write({
  group: 'Memory',
  name: 'JS heap at the end of the run (MB)',
  ms: await page.evaluate(() =>
    Math.round(performance.memory.usedJSHeapSize / 1_048_576)
  ),
  unit: 'MB'
})
await context.close()
rmSync(profile, { recursive: true, force: true })
