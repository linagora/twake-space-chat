import { readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const DIST = 'dist'
// A tree of its own, not a .br beside each file: nginx names the content type
// after the extension (docker/nginx/default.conf)
const BROTLI = join(DIST, 'br')
const BROTLI_DIRS = ['static', 'assets/mediapipe']

const TYPES = /\.(js|css|html|json|svg|wasm|map|woff2?)$/
const walk = dir =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })

const toGzip = promisify(gzip)
const toBrotli = promisify(brotliCompress)

const files = walk(DIST).filter(
  path =>
    TYPES.test(path) &&
    !path.startsWith(BROTLI) &&
    !path.endsWith('.woff2') &&
    statSync(path).size >= 1024
)

async function writeBrotli(path, content) {
  const name = relative(DIST, path)
  if (path.endsWith('.map')) return
  if (!BROTLI_DIRS.some(dir => name.startsWith(`${dir}/`))) return
  const target = join(BROTLI, name)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(
    target,
    await toBrotli(content, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
        [constants.BROTLI_PARAM_SIZE_HINT]: content.length
      }
    })
  )
}

await Promise.all(
  files.map(async path => {
    const content = readFileSync(path)
    await writeFile(`${path}.gz`, await toGzip(content, { level: 9 }))
    await writeBrotli(path, content)
  })
)
