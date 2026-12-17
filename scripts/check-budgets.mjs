// Size budgets of the build (phase 9), run after `npm run build`: the
// JavaScript the first page needs, gzipped, and no WebAssembly in it (the
// 7.8 MB Rust crypto comes after sign-in, with its own chunk).
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// The page does not carry matrix-js-sdk (the shared worker does, D529):
// 628 kB measured on 2026-10-31; the panels of a room (call view, poll,
// Create, viewers, emoji picker) in their own chunks: 622 kB, plus 3 %.
// twake-mui brings a good part of the rest (its index keeps every
// component, and its markdown parser). 644 kB on 2026-11-09 after nine PRs
// of 0.1 to 0.7 kB each: 650 while code is moved out of the first page, then
// back to 640 (D644). 654 kB on 2026-12-09 after twenty PRs, the calendar
// meetings moved out of the first page: 660, to deploy (D912). 661 kB on
// 2026-12-15 with the status after the last word of flat rows, which must
// place before the first paint: 662 (Clément). 663 kB on 2026-12-15 with the
// card of a Drive share: its ten coloured file icons come with the one module
// of twake-icons, which the first page loads: 664 (Clément, D942). 666 kB on
// 2026-12-16 with the gallery shown at once on send, whose upload state runs
// from the first send: 667 (Clément, D944). 668.1 kB on 2026-12-16 with the
// bot accounts on top, read only on every write of a supervised account
// before its first paint: 669 (Clément, D946). 670 kB on 2026-12-16 with the
// forum room, its use cases and strings, its screens loaded on demand: 670
// (Clément, D949). 670.x kB on 2026-12-17 with the emoticons of the composer
// and the Pac-Man of the bubbles, both drawn by the first page: 671 (D955)
const INITIAL_JS_GZIP_KB = 671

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
