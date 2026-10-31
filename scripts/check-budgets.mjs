// Size budgets of the build (phase 9), run after `npm run build`: the
// JavaScript the first page needs, gzipped, and no WebAssembly in it (the
// 7.8 MB Rust crypto comes after sign-in, with its own chunk).
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// twake-mui 12 brings 35 kB of its own: its index keeps every component;
// twake-mui 18 adds 29 kB more (859 → 888 kB, measured 2026-10-28);
// the features of 2026-10-29 reach 901 kB; the panels of a room (call view,
// poll, Create, viewers, emoji picker) in their own chunks: 900 kB (2026-10-31)
// ponytail: raised, not cut; lazy-load what twake-mui 18 pulls in (its
// markdown parser) to win it back
const INITIAL_JS_GZIP_KB = 910

const html = readFileSync('dist/index.html', 'utf8')
const scripts = [...html.matchAll(/<script[^>]+src="(\/static\/[^"]+)"/g)].map(
  match => match[1]
)
const gzipKb = scripts.reduce(
  (total, path) => total + gzipSync(readFileSync(`dist${path}`)).length / 1024,
  0
)

const failures = []
if (gzipKb > INITIAL_JS_GZIP_KB) {
  failures.push(
    `initial JavaScript ${gzipKb.toFixed(0)} kB gzip > ${String(INITIAL_JS_GZIP_KB)} kB`
  )
}
if (html.includes('.wasm')) failures.push('the first page loads WebAssembly')

process.stdout.write(
  `initial JavaScript: ${gzipKb.toFixed(0)} kB gzip (budget ${String(INITIAL_JS_GZIP_KB)} kB), ${String(scripts.length)} files\n`
)
if (failures.length > 0) {
  process.stderr.write(`Budgets exceeded: ${failures.join('; ')}\n`)
  process.exit(1)
}
