// The public web pages of the Broadcasts of Twake Chat (DECISION.md D90):
// reading a Broadcast through the client API of the homeserver, and its HTML.
// Everything here is pure but `createMatrix`, so that the tests run offline.

/** The `type` of the `m.room.create` of a Broadcast (src/domain/room.ts). */
export const PAGE_ROOM_TYPE = 'app.twake.chat.page'
/** How its page looks (src/adapters/matrix/MatrixRoomManagement.ts). */
export const PAGE_STYLE_TYPE = 'app.twake.chat.page_style'

/** The posts shown on a page, newest first. */
const POST_LIMIT = 30

/** The address of a page, as the app checks it (`isValidSlug`). */
export function isValidSlug(slug) {
  return /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug)
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `mxc://server/id` as `{ server, id }`, or null for anything else. */
export function parseMxc(url) {
  const match =
    typeof url === 'string'
      ? /^mxc:\/\/([A-Za-z0-9.:-]+)\/([A-Za-z0-9_-]+)$/.exec(url)
      : null
  return match ? { server: match[1], id: match[2] } : null
}

/**
 * What a page shows, from the state and the latest messages of its room;
 * null when the room is not an open Broadcast: never a page for a channel,
 * a Broadcast on invitation or on approval, or a history kept to members.
 */
export function readPage(slug, state, messages) {
  const of = (type, key = '') =>
    state.find(event => event.type === type && event.state_key === key)
      ?.content ?? {}
  if (of('m.room.create').type !== PAGE_ROOM_TYPE) return null
  if (of('m.room.join_rules').join_rule !== 'public') return null
  if (of('m.room.history_visibility').history_visibility !== 'world_readable') {
    return null
  }
  const style = of(PAGE_STYLE_TYPE)
  const names = new Map(
    state
      .filter(event => event.type === 'm.room.member')
      .map(event => [event.state_key, event.content?.displayname])
  )
  // The latest text of each edited post (m.replace), applied to it
  const edits = new Map()
  for (const event of [...messages].reverse()) {
    const relation = event.content?.['m.relates_to']
    if (
      relation?.rel_type === 'm.replace' &&
      isRecord(event.content['m.new_content'])
    ) {
      edits.set(relation.event_id, event.content['m.new_content'])
    }
  }
  const posts = messages
    .filter(event => {
      const relation = event.content?.['m.relates_to']
      return (
        event.type === 'm.room.message' &&
        // A redacted post has no body; edits and thread replies are no posts
        typeof event.content?.body === 'string' &&
        relation?.rel_type !== 'm.replace' &&
        relation?.rel_type !== 'm.thread'
      )
    })
    .slice(0, POST_LIMIT)
    .map(event => {
      const content = edits.get(event.event_id) ?? event.content
      const isImage = content.msgtype === 'm.image' && parseMxc(content.url)
      return {
        id: event.event_id,
        author: names.get(event.sender) || event.sender,
        at: event.origin_server_ts,
        text: isImage ? '' : String(content.body ?? ''),
        image: isImage
          ? { url: content.url, alt: String(content.body ?? '') }
          : null
      }
    })
  const color = typeof style.accent_color === 'string' ? style.accent_color : ''
  return {
    slug,
    name: String(of('m.room.name').name ?? slug),
    topic: String(of('m.room.topic').topic ?? ''),
    avatarUrl: parseMxc(of('m.room.avatar').url)
      ? of('m.room.avatar').url
      : null,
    coverUrl: parseMxc(style.cover_url) ? style.cover_url : null,
    accentColor: /^#[0-9a-f]{6}$/i.test(color) ? color : '#2b6cb0',
    followerCount: state.filter(
      event =>
        event.type === 'm.room.member' && event.content?.membership === 'join'
    ).length,
    posts
  }
}

/** Every media a page shows: the only ones its media route serves. */
export function mediaOf(page) {
  return new Set(
    [
      page.avatarUrl,
      page.coverUrl,
      ...page.posts.map(post => post.image?.url)
    ].filter(Boolean)
  )
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Escaped text, its lines kept and its web links made links. */
function renderText(text) {
  return escapeHtml(text)
    .replace(
      /https?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g,
      url => `<a href="${url}" rel="nofollow noopener">${url}</a>`
    )
    .replace(/\n/g, '<br>')
}

/** The path of a media of the page, on this service. */
export function mediaPath(slug, mxc) {
  const media = parseMxc(mxc)
  return `/b/${slug}/media/${encodeURIComponent(media.server)}/${media.id}`
}

/** JSON inside a script element: no « < » may end it. */
function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

/** The HTML of a page, for people and for search engines. */
export function renderPage(page, { publicUrl, chatUrl = null, lang = 'en' }) {
  const url = `${publicUrl}/b/${page.slug}`
  const image = page.coverUrl ?? page.avatarUrl
  const imageUrl = image ? publicUrl + mediaPath(page.slug, image) : null
  const description = page.topic.slice(0, 300)
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    name: page.name,
    mainEntity: {
      '@type': 'Organization',
      name: page.name,
      ...(description ? { description } : {}),
      ...(imageUrl ? { image: imageUrl } : {})
    },
    hasPart: page.posts.map(post => ({
      '@type': 'SocialMediaPosting',
      datePublished: new Date(post.at).toISOString(),
      author: { '@type': 'Person', name: post.author },
      ...(post.text ? { text: post.text } : {}),
      ...(post.image
        ? { image: publicUrl + mediaPath(page.slug, post.image.url) }
        : {})
    }))
  }
  const meta = [
    ['description', description],
    ['og:type', 'profile'],
    ['og:title', page.name],
    ['og:description', description],
    ['og:url', url],
    ...(imageUrl ? [['og:image', imageUrl]] : []),
    ['twitter:card', imageUrl ? 'summary_large_image' : 'summary']
  ]
    .map(([name, content]) =>
      name.startsWith('og:')
        ? `<meta property="${name}" content="${escapeHtml(content)}">`
        : `<meta name="${name}" content="${escapeHtml(content)}">`
    )
    .join('\n    ')
  const posts = page.posts
    .map(
      post => `<li class="post">
          <p class="meta"><span>${escapeHtml(post.author)}</span> · <time datetime="${new Date(post.at).toISOString()}">${escapeHtml(new Date(post.at).toISOString().slice(0, 10))}</time></p>
          ${post.text ? `<p>${renderText(post.text)}</p>` : ''}
          ${post.image ? `<img src="${mediaPath(page.slug, post.image.url)}" alt="${escapeHtml(post.image.alt)}" loading="lazy">` : ''}
        </li>`
    )
    .join('\n        ')
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(page.name)}</title>
    <link rel="canonical" href="${escapeHtml(url)}">
    ${meta}
    <script type="application/ld+json">${jsonForScript(structured)}</script>
    <style>
      :root { --accent: ${page.accentColor}; --bg: #ffffff; --fg: #1b1b1f; --muted: #5d5e61; --card: #f4f4f6; }
      @media (prefers-color-scheme: dark) { :root { --bg: #121214; --fg: #ececf0; --muted: #b4b5b9; --card: #1e1e22; } }
      * { box-sizing: border-box; }
      body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; }
      .cover { height: 180px; background: var(--accent); }
      .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
      main { max-width: 680px; margin: 0 auto; padding: 0 16px 48px; }
      header { display: flex; gap: 16px; align-items: flex-end; margin-top: -48px; }
      header img, .avatar { width: 96px; height: 96px; border-radius: 50%; border: 4px solid var(--bg); background: var(--accent); object-fit: cover; flex: none; }
      h1 { margin: 0 0 4px; font-size: 1.75rem; }
      .muted, .meta { color: var(--muted); }
      .meta { font-size: .875rem; margin: 0 0 8px; }
      ul { list-style: none; padding: 0; }
      .post { background: var(--card); border-radius: 12px; padding: 16px; margin: 16px 0; border-left: 4px solid var(--accent); }
      .post p { margin: 0 0 8px; overflow-wrap: anywhere; }
      .post img { max-width: 100%; border-radius: 8px; }
      a { color: var(--fg); text-decoration-color: var(--accent); }
      .follow { display: inline-block; margin-top: 16px; padding: 8px 16px; border-radius: 8px; background: var(--fg); color: var(--bg); text-decoration: none; }
    </style>
  </head>
  <body>
    <div class="cover">${page.coverUrl ? `<img src="${mediaPath(page.slug, page.coverUrl)}" alt="">` : ''}</div>
    <main>
      <header>
        ${page.avatarUrl ? `<img src="${mediaPath(page.slug, page.avatarUrl)}" alt="">` : '<span class="avatar" aria-hidden="true"></span>'}
        <div>
          <h1>${escapeHtml(page.name)}</h1>
          <p class="muted" data-testid="followers">${page.followerCount} ${page.followerCount === 1 ? 'follower' : 'followers'}</p>
        </div>
      </header>
      ${page.topic ? `<p>${renderText(page.topic)}</p>` : ''}
      ${chatUrl ? `<a class="follow" href="${escapeHtml(chatUrl)}/broadcasts">Follow in Twake Chat</a>` : ''}
      <h2>Posts</h2>
      ${
        page.posts.length > 0
          ? `<ul>
        ${posts}
      </ul>`
          : '<p class="muted">Nothing posted yet.</p>'
      }
    </main>
  </body>
</html>
`
}

/** The open Broadcasts of the directory, for search engines. */
export function renderSitemap(rooms, { publicUrl, serverName }) {
  const urls = rooms
    .filter(
      room =>
        room.room_type === PAGE_ROOM_TYPE &&
        room.join_rule !== 'knock' &&
        room.world_readable === true &&
        typeof room.canonical_alias === 'string' &&
        room.canonical_alias.endsWith(`:${serverName}`)
    )
    .map(room =>
      room.canonical_alias.slice(1, room.canonical_alias.indexOf(':'))
    )
    .filter(isValidSlug)
    .map(
      slug => `  <url><loc>${escapeHtml(`${publicUrl}/b/${slug}`)}</loc></url>`
    )
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`
}

export function renderRobots(publicUrl) {
  return `User-agent: *\nAllow: /b/\nSitemap: ${publicUrl}/sitemap.xml\n`
}

/**
 * The client API of the homeserver, as the service account: it reads the
 * rooms anyone may read, and joins one only when the server asks it to.
 */
export function createMatrix({
  homeserverUrl,
  accessToken,
  fetch = globalThis.fetch
}) {
  const call = async (method, path, body) => {
    const response = await fetch(homeserverUrl + path, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body ? { 'content-type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    })
    return response
  }
  const json = async (method, path, body) => {
    const response = await call(method, path, body)
    if (!response.ok) {
      const error = new Error(`${method} ${path}: ${response.status}`)
      error.status = response.status
      throw error
    }
    return response.json()
  }
  const room = id => `/_matrix/client/v3/rooms/${encodeURIComponent(id)}`
  return {
    async resolveAlias(alias) {
      try {
        const { room_id: roomId } = await json(
          'GET',
          `/_matrix/client/v3/directory/room/${encodeURIComponent(alias)}`
        )
        return roomId
      } catch (error) {
        if (error.status === 404) return null
        throw error
      }
    },
    async readRoom(roomId) {
      const read = () =>
        Promise.all([
          json('GET', `${room(roomId)}/state`),
          json(
            'GET',
            `${room(roomId)}/messages?dir=b&limit=100&filter=${encodeURIComponent(
              JSON.stringify({ types: ['m.room.message'] })
            )}`
          )
        ])
      let answers
      try {
        answers = await read()
      } catch (error) {
        // A homeserver that lets no one read a room they are not in: join it
        if (error.status !== 403) throw error
        await json(
          'POST',
          `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
          {}
        )
        answers = await read()
      }
      return { state: answers[0], messages: answers[1].chunk ?? [] }
    },
    async listPages() {
      const { chunk } = await json('POST', '/_matrix/client/v3/publicRooms', {
        limit: 500,
        filter: { room_types: [PAGE_ROOM_TYPE] }
      })
      return chunk ?? []
    },
    download(server, id) {
      return call(
        'GET',
        `/_matrix/client/v1/media/download/${encodeURIComponent(server)}/${encodeURIComponent(id)}`
      )
    }
  }
}
