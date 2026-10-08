// The public web pages of the Broadcasts (DECISION.md D89): `/b/<slug>` for
// an open Broadcast, its media, `/sitemap.xml` and `/robots.txt`. Read only:
// following, posting and reacting happen in Twake Chat.
import { createServer } from 'node:http'
import { Readable } from 'node:stream'

import {
  createMatrix,
  isValidSlug,
  mediaOf,
  readPage,
  renderPage,
  renderRobots,
  renderSitemap
} from './pages.mjs'

/** How long a page is kept before the homeserver is read again. */
const CACHE_MS = 60_000

const HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  // No script runs on a page; images come from this service only
  'content-security-policy':
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cache-control': 'public, max-age=60'
}

/** What a page may serve as a media: never a document that runs script. */
function isServedMedia(type) {
  return /^(image\/(png|jpeg|gif|webp|avif)|video\/[\w.+-]+|audio\/[\w.+-]+)$/.test(
    type
  )
}

export function createPagesServer({
  matrix,
  serverName,
  publicUrl,
  chatUrl = null,
  lang = 'en',
  now = Date.now
}) {
  const cache = new Map()

  /** The page of a slug, read at most once a minute; null: none to show. */
  async function pageOf(slug) {
    const cached = cache.get(slug)
    if (cached && now() - cached.at < CACHE_MS) return cached.page
    const roomId = await matrix.resolveAlias(`#${slug}:${serverName}`)
    const page = roomId
      ? (({ state, messages }) => readPage(slug, state, messages))(
          await matrix.readRoom(roomId)
        )
      : null
    cache.set(slug, { at: now(), page })
    return page
  }

  const send = (response, status, headers, body) => {
    response.writeHead(status, headers)
    response.end(body)
  }
  const notFound = response =>
    send(
      response,
      404,
      HTML_HEADERS,
      '<!doctype html><html lang="en"><title>Not found</title><h1>Not found</h1></html>'
    )

  return createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url ?? '/', 'http://pages')
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        send(response, 405, { allow: 'GET, HEAD' }, '')
        return
      }
      if (pathname === '/healthz') {
        send(response, 200, { 'content-type': 'text/plain' }, 'ok\n')
        return
      }
      if (pathname === '/robots.txt') {
        send(
          response,
          200,
          { 'content-type': 'text/plain' },
          renderRobots(publicUrl)
        )
        return
      }
      if (pathname === '/sitemap.xml') {
        const rooms = await matrix.listPages()
        send(
          response,
          200,
          {
            'content-type': 'application/xml',
            'cache-control': 'public, max-age=300'
          },
          renderSitemap(rooms, { publicUrl, serverName })
        )
        return
      }
      const pageMatch = /^\/b\/([^/]+)\/?$/.exec(pathname)
      if (pageMatch) {
        const slug = pageMatch[1]
        const page = isValidSlug(slug) ? await pageOf(slug) : null
        if (!page) {
          notFound(response)
          return
        }
        send(
          response,
          200,
          HTML_HEADERS,
          renderPage(page, { publicUrl, chatUrl, lang })
        )
        return
      }
      const mediaMatch =
        /^\/b\/([^/]+)\/media\/([^/]+)\/([A-Za-z0-9_-]+)$/.exec(pathname)
      if (mediaMatch) {
        const [, slug, server, id] = mediaMatch
        const page = isValidSlug(slug) ? await pageOf(slug) : null
        // Only what the page shows: never any media of the homeserver
        if (
          !page ||
          !mediaOf(page).has(`mxc://${decodeURIComponent(server)}/${id}`)
        ) {
          notFound(response)
          return
        }
        const upstream = await matrix.download(decodeURIComponent(server), id)
        const type =
          upstream.headers.get('content-type')?.split(';')[0]?.trim() ?? ''
        if (!upstream.ok || !upstream.body || !isServedMedia(type)) {
          notFound(response)
          return
        }
        response.writeHead(200, {
          'content-type': type,
          'content-disposition': 'inline',
          'content-security-policy': "default-src 'none'; sandbox",
          'x-content-type-options': 'nosniff',
          'cache-control': 'public, max-age=3600'
        })
        Readable.fromWeb(upstream.body).pipe(response)
        return
      }
      notFound(response)
    } catch (error) {
      process.stderr.write(`${String(error?.stack ?? error)}\n`)
      send(
        response,
        502,
        { 'content-type': 'text/plain' },
        'The homeserver did not answer.\n'
      )
    }
  })
}

// Run as a program: the configuration comes from the environment
if (import.meta.url === `file://${process.argv[1]}`) {
  const required = name => {
    const value = process.env[name]
    if (!value) throw new Error(`${name} is required`)
    return value
  }
  const server = createPagesServer({
    matrix: createMatrix({
      homeserverUrl: required('HOMESERVER_URL').replace(/\/+$/, ''),
      accessToken: required('ACCESS_TOKEN')
    }),
    serverName: required('SERVER_NAME'),
    publicUrl: required('PUBLIC_URL').replace(/\/+$/, ''),
    chatUrl: process.env.CHAT_URL?.replace(/\/+$/, '') || null,
    lang: process.env.PAGE_LANG || 'en'
  })
  const port = Number(process.env.PORT || 8090)
  server.listen(port, () => {
    process.stdout.write(`broadcast-pages on port ${port}
`)
  })
}
