import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const conf = readFileSync(
  join(__dirname, '../../docker/nginx/default.conf'),
  'utf8'
)

const bodyOf = (location: string): string => {
  const start = conf.indexOf(`location ${location} {`)
  if (start < 0) throw new Error(`no location ${location}`)
  return conf.slice(start, conf.indexOf('\n    }\n', start))
}
const cacheOf = (location: string): string | undefined =>
  /add_header Cache-Control "([^"]+)"/.exec(bodyOf(location))?.[1]

const [, pattern = '', tree] =
  /map \$http_accept_encoding \$brotli_tree \{[^}]*"~\*(.+)" "([^"]+)";/.exec(
    conf
  ) ?? []
const accepts = (header: string): boolean =>
  new RegExp(pattern, 'i').test(header)

describe('the brotli files served without the module', () => {
  it.each([
    'br',
    'gzip, deflate, br, zstd',
    'gzip,br',
    'br;q=1.0, gzip;q=0.8',
    'gzip, br ; q=0.05'
  ])('go to a client that accepts br: %s', header => {
    expect(accepts(header)).toBe(true)
  })

  it.each([
    '',
    'gzip, deflate',
    'identity',
    'br;q=0, gzip',
    'gzip, br;q=0.000',
    'brotli',
    'x-br, gzip'
  ])('never go to a client that does not: « %s »', header => {
    expect(accepts(header)).toBe(false)
  })

  it.each(['/static/', '/assets/mediapipe/'])(
    'keep the cache and the security headers of %s',
    location => {
      expect(bodyOf(location)).toContain(
        'if (-f $document_root$brotli_tree$uri)'
      )
      expect(cacheOf(`${String(tree)}${location}`)).toBe(cacheOf(location))
      expect(bodyOf(`${String(tree)}${location}`)).toContain(
        'snippets/security-headers.conf'
      )
    }
  )

  it.each(['/static/', '/assets/mediapipe/'])(
    'say what they are, once compressed and per Accept-Encoding: %s',
    location => {
      const body = bodyOf(`${String(tree)}${location}`)

      expect(body).toContain('internal;')
      expect(body).toContain('gzip off;')
      expect(body).toContain('add_header Content-Encoding br;')
      expect(body).toContain('add_header Vary Accept-Encoding;')
    }
  )
})
