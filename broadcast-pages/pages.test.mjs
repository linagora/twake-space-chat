import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  PAGE_ROOM_TYPE,
  readPage,
  renderPage,
  renderSitemap
} from './pages.mjs'
import { createPagesServer } from './server.mjs'

const state = ({
  type = PAGE_ROOM_TYPE,
  joinRule = 'public',
  history = 'world_readable'
} = {}) => [
  { type: 'm.room.create', state_key: '', content: { type } },
  {
    type: 'm.room.join_rules',
    state_key: '',
    content: { join_rule: joinRule }
  },
  {
    type: 'm.room.history_visibility',
    state_key: '',
    content: { history_visibility: history }
  },
  { type: 'm.room.name', state_key: '', content: { name: 'Le <Figaro>' } },
  { type: 'm.room.avatar', state_key: '', content: { url: 'mxc://hs/avatar' } },
  {
    type: 'm.room.member',
    state_key: '@ed:hs',
    content: { membership: 'join', displayname: 'Ed' }
  }
]

const post = (id, body, extra = {}) => ({
  type: 'm.room.message',
  event_id: id,
  sender: '@ed:hs',
  origin_server_ts: 1_760_000_000_000,
  content: { msgtype: 'm.text', body, ...extra }
})

test('an open Broadcast only: never a channel, an invitation, an approval or a members-only history', () => {
  assert.notEqual(readPage('figaro', state(), []), null)
  assert.equal(readPage('figaro', state({ type: null }), []), null)
  assert.equal(readPage('figaro', state({ joinRule: 'invite' }), []), null)
  assert.equal(readPage('figaro', state({ joinRule: 'knock' }), []), null)
  assert.equal(readPage('figaro', state({ history: 'shared' }), []), null)
})

test('the posts: edits applied, thread replies, redactions and edits themselves left out', () => {
  const page = readPage('figaro', state(), [
    post('$edit', '* new', {
      'm.relates_to': { rel_type: 'm.replace', event_id: '$1' },
      'm.new_content': { msgtype: 'm.text', body: 'Shooting has started' }
    }),
    post('$reply', 'a comment', {
      'm.relates_to': { rel_type: 'm.thread', event_id: '$1' }
    }),
    { ...post('$gone', ''), content: {} },
    post('$1', 'Shooting starts')
  ])
  assert.deepEqual(
    page.posts.map(each => [each.id, each.text, each.author]),
    [['$1', 'Shooting has started', 'Ed']]
  )
})

test('the HTML escapes what people wrote and never carries their HTML', () => {
  const page = readPage('figaro', state(), [
    post('$1', '<script>alert(1)</script> https://example.org/a?b=1&c=2', {
      format: 'org.matrix.custom.html',
      formatted_body: '<img src=x onerror=alert(1)>'
    })
  ])
  const html = renderPage(page, { publicUrl: 'https://pages.test' })
  assert.ok(!html.includes('<script>alert'))
  assert.ok(!html.includes('onerror'))
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(html.includes('<title>Le &lt;Figaro&gt;</title>'))
  assert.ok(
    html.includes('<link rel="canonical" href="https://pages.test/b/figaro">')
  )
  assert.ok(
    html.includes(
      'property="og:image" content="https://pages.test/b/figaro/media/hs/avatar"'
    )
  )
  assert.ok(html.includes('href="https://example.org/a?b=1&amp;c=2"'))
  // The structured data never closes its script element
  const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(
    html
  )[1]
  assert.ok(!ld.includes('<'))
  assert.equal(JSON.parse(ld)['@type'], 'ProfilePage')
})

test('the sitemap lists the open Broadcasts of this server only', () => {
  const xml = renderSitemap(
    [
      {
        room_type: PAGE_ROOM_TYPE,
        join_rule: 'public',
        world_readable: true,
        canonical_alias: '#figaro:hs'
      },
      {
        room_type: PAGE_ROOM_TYPE,
        join_rule: 'knock',
        world_readable: false,
        canonical_alias: '#club:hs'
      },
      {
        room_type: PAGE_ROOM_TYPE,
        join_rule: 'public',
        world_readable: true,
        canonical_alias: '#other:elsewhere'
      },
      {
        join_rule: 'public',
        world_readable: true,
        canonical_alias: '#channel:hs'
      }
    ],
    { publicUrl: 'https://pages.test', serverName: 'hs' }
  )
  assert.ok(xml.includes('<loc>https://pages.test/b/figaro</loc>'))
  assert.equal((xml.match(/<loc>/g) ?? []).length, 1)
})

/** A homeserver with one open Broadcast, `#figaro:hs`, and one channel. */
function fakeMatrix() {
  const downloads = []
  return {
    downloads,
    resolveAlias: alias =>
      Promise.resolve(
        alias === '#figaro:hs'
          ? '!page'
          : alias === '#channel:hs'
            ? '!channel'
            : null
      ),
    readRoom: roomId =>
      Promise.resolve({
        state: roomId === '!page' ? state() : state({ type: null }),
        messages: [post('$1', 'Hello')]
      }),
    listPages: () => Promise.resolve([]),
    download: (server, id) => {
      downloads.push(`${server}/${id}`)
      return Promise.resolve(
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { 'content-type': 'image/png' }
        })
      )
    }
  }
}

async function withServer(run) {
  const matrix = fakeMatrix()
  const server = createPagesServer({
    matrix,
    serverName: 'hs',
    publicUrl: 'https://pages.test'
  })
  await new Promise(resolve => server.listen(0, resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    await run(base, matrix)
  } finally {
    server.close()
  }
}

test('the server: a page, its media only, a 404 for anything else', async () => {
  await withServer(async (base, matrix) => {
    const page = await fetch(`${base}/b/figaro`)
    assert.equal(page.status, 200)
    assert.match(
      page.headers.get('content-security-policy'),
      /default-src 'none'/
    )
    assert.ok((await page.text()).includes('Hello'))

    assert.equal((await fetch(`${base}/b/channel`)).status, 404)
    assert.equal((await fetch(`${base}/b/nobody`)).status, 404)
    assert.equal((await fetch(`${base}/b/Not_A_Slug`)).status, 404)

    const avatar = await fetch(`${base}/b/figaro/media/hs/avatar`)
    assert.equal(avatar.status, 200)
    assert.equal(avatar.headers.get('content-type'), 'image/png')
    // A media the page does not show is never asked for
    assert.equal((await fetch(`${base}/b/figaro/media/hs/private`)).status, 404)
    assert.deepEqual(matrix.downloads, ['hs/avatar'])

    assert.match(
      await (await fetch(`${base}/robots.txt`)).text(),
      /Sitemap: https:\/\/pages.test\/sitemap.xml/
    )
  })
})
