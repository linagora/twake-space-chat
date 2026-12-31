import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const INITIAL_JS_GZIP_KB = 330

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
if (/<(?:script|link)[^>]+\.wasm/.test(html))
  failures.push('the first page loads WebAssembly')

process.stdout.write(
  `initial JavaScript: ${gzipKb.toFixed(0)} kB gzip (budget ${String(INITIAL_JS_GZIP_KB)} kB), ${String(scripts.length)} files\n`
)
if (failures.length > 0) {
  process.stderr.write(`Budgets exceeded: ${failures.join('; ')}\n`)
  process.exit(1)
}
