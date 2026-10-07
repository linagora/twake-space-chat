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
 * Twake Space greets the frame on each of its loads (`twake-embed:hello`),
 * and in answer to its `twake-embed:ready` (the app may boot after the load).
 * It records what the frame reports
 * (`twake-embed:path`); the frame owns no history entry, so the page must
 * not grow one.
 */
export const spacePage = (roomId: string): string =>
  `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
  window.paths = []
  const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
  addEventListener('message', event => {
    if (event.origin === location.origin && event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:path') window.paths.push(event.data)
  })
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe name="${FRAME}" title="Chat" style="border:0;width:100vw;height:90vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
  allow="clipboard-read; clipboard-write; fullscreen"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(roomId)}"></iframe></main></body></html>`
