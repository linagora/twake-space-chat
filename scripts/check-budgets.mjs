// Size budgets of the build (phase 9), run after `npm run build`: the
// JavaScript the first page needs, gzipped, and no WebAssembly in it (the
// 7.8 MB Rust crypto comes after sign-in, with its own chunk).
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const INITIAL_JS_GZIP_KB = 850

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

console.log(
  `initial JavaScript: ${gzipKb.toFixed(0)} kB gzip (budget ${String(INITIAL_JS_GZIP_KB)} kB), ${String(scripts.length)} files`
)
if (failures.length > 0) {
  console.error(`Budgets exceeded: ${failures.join('; ')}`)
  process.exit(1)
}
