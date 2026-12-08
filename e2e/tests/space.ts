// The page of Twake Space that frames the embed route of a room, for the
// tests of the embed.
/**
 * The Chat tab of Twake Space (D39, ADR 010): a page that frames the embed
 * route of a room. Served here on the origin of the app, the dev server
 * sends no frame-ancestors (the image does, docker/nginx/embed-headers.conf)
 */
export const SPACE_PAGE = '/twake-space-e2e/chat'
/** The name Twake Space gives the frame (`<name>:overlay` is its overlay) */
export const FRAME = 'twake-embed-chat'
/**
 * The overlay Twake Space frames over its whole page, on the origin of Chat
 * (D111): it shows only the region the frame reports
 * (`twake-embed:overlay-region`), the clip path of `OverlayFrame` of
 * twake-mui
 */
export const OVERLAY = `${FRAME}:overlay`
/**
 * Twake Space greets the frame on each of its loads (`twake-embed:hello`),
 * and in answer to its `twake-embed:ready` (the app may boot after the load).
 * It records what the frame reports
 * (`twake-embed:path`, `twake-embed:overlay-region`); the frame owns no
 * history entry, so the page must not grow one.
 */
export const spacePage = (roomId: string): string =>
  `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
  window.paths = []
  window.regions = []
  window.pips = []
  window.metadata = []
  window.scrolls = []
  window.loginRequired = 0
  const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
  const clipPath = region =>
    region === 'full' ? 'none'
    : region.length === 0 ? 'inset(0 0 100% 0)'
    : "path('" + region.map(b => 'M' + b.x + ' ' + b.y + 'h' + b.width + 'v' + b.height + 'h' + -b.width + 'Z').join(' ') + "')"
  const showOverlay = region => {
    const overlay = document.querySelector('iframe[name="${OVERLAY}"]')
    const empty = region !== 'full' && region.length === 0
    overlay.style.clipPath = clipPath(region)
    // A dialog there leaves the rest of the page out of reach
    document.querySelector('main').inert = region === 'full'
    overlay.toggleAttribute('aria-hidden', empty)
    if (empty) overlay.tabIndex = -1
    else overlay.removeAttribute('tabindex')
  }
  addEventListener('message', event => {
    if (event.origin === location.origin && event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:path') window.paths.push(event.data)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:login-required') window.loginRequired += 1
    if (event.origin === location.origin && event.data?.type === 'twake-embed:metadata') window.metadata.push(event.data.metadata)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:pip') window.pips.push(event.data.url)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:scroll') window.scrolls.push(event.data.scrolled)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:overlay-region') {
      window.regions.push(event.data.region)
      showOverlay(event.data.region)
    }
  })
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe name="${FRAME}" title="Chat" style="border:0;width:100vw;height:90vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
  allow="clipboard-read; clipboard-write; fullscreen"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(roomId)}"></iframe></main>
<iframe name="${OVERLAY}" title="Chat overlay" aria-hidden="true" tabindex="-1"
  style="position:fixed;inset:0;width:100%;height:100%;border:0;background:transparent;color-scheme:normal;clip-path:inset(0 0 100% 0)"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
  allow="clipboard-read; clipboard-write; fullscreen"
  src="/embed/overlay.html"></iframe></body></html>`
