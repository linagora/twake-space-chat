// What the browser may keep of the page (nginx, docker/nginx/default.conf): a
// tab it restores must never run a build older than the one served, so every
// answer that is index.html says no-store. The config is read, not run: a
// small model of how nginx picks a location and follows try_files.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

interface Location {
  prefix: string
  isExact: boolean
  body: string
}

const conf = readFileSync(
  join(__dirname, '../../docker/nginx/default.conf'),
  'utf8'
)

function locationsOf(text: string): Location[] {
  const found: Location[] = []
  const opening = /location\s+(=|\^~)?\s*(\S+)\s*\{/g
  for (let m = opening.exec(text); m; m = opening.exec(text)) {
    let depth = 1
    let end = opening.lastIndex
    while (depth > 0 && end < text.length) {
      if (text[end] === '{') depth++
      if (text[end] === '}') depth--
      end++
    }
    found.push({
      prefix: m[2] ?? '',
      isExact: m[1] === '=',
      body: text.slice(opening.lastIndex, end - 1)
    })
    opening.lastIndex = end
  }
  return found
}

const locations = locationsOf(conf)

function locationOf(uri: string): Location {
  const exact = locations.find(each => each.isExact && each.prefix === uri)
  if (exact) return exact
  const longest = locations
    .filter(each => !each.isExact && uri.startsWith(each.prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0]
  if (!longest) throw new Error(`no location for ${uri}`)
  return longest
}

const FILES = new Set([
  '/index.html',
  '/robots.txt',
  '/embed/overlay.html',
  '/static/app.1a2b3c.js'
])

interface Served {
  file: string
  cacheControl: string | undefined
}

function serve(uri: string): Served {
  const { body } = locationOf(uri)
  const tryFiles = /try_files\s+([^;]+);/.exec(body)?.[1]?.split(/\s+/) ?? []
  const fallback = tryFiles.at(-1) ?? ''
  const hit = tryFiles
    .slice(0, -1)
    .map(each => (each === '$uri' ? uri : each))
    .find(each => FILES.has(each))
  const target = hit ?? (fallback.startsWith('=') ? null : fallback)
  if (target === null) throw new Error(`${uri} is not served`)
  // The last argument of try_files is an internal redirect: its location
  // answers, not the one that redirected.
  const answering = hit ? body : locationOf(target).body
  const header = /add_header\s+Cache-Control\s+"([^"]+)"/.exec(answering)
  const file = hit ?? (FILES.has(target) ? target : fallback)
  return { file, cacheControl: header?.[1] }
}

describe('the cache of the page', () => {
  it.each([
    ['the root', '/'],
    ['an app route', '/rooms/!abc:hs.test'],
    ['the callback of the sign-in', '/callback'],
    ['index.html asked by its name', '/index.html'],
    ['the frame of Twake Space', '/embed/rooms/!abc:hs.test'],
    ['the frame without a room', '/embed/'],
    ['the service page of the intents', '/intents'],
    ['the callback of the Twake SSO', '/oidc/callback']
  ])('is never stored where the answer is index.html: %s', (_name, uri) => {
    const served = serve(uri)

    expect(served.file).toBe('/index.html')
    expect(served.cacheControl).toBe('no-store')
  })

  it('keeps no-cache for the other files of the app', () => {
    expect(serve('/robots.txt').cacheControl).toBe('no-cache')
  })

  it('keeps the immutable cache of the hashed files', () => {
    expect(serve('/static/app.1a2b3c.js').cacheControl).toContain('immutable')
  })
})
