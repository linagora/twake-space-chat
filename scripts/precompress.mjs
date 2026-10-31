// Writes a .gz next to every text file of dist/ so that nginx (gzip_static)
// serves it as it is instead of compressing it at each request.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const TYPES = /\.(js|css|html|json|svg|wasm|map|woff2?)$/
const walk = dir =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })

for (const path of walk('dist')) {
  // woff2 is already compressed: no gain
  if (
    !TYPES.test(path) ||
    path.endsWith('.woff2') ||
    statSync(path).size < 1024
  )
    continue
  writeFileSync(`${path}.gz`, gzipSync(readFileSync(path), { level: 9 }))
}
