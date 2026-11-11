import {
  connectToTwakeSpace,
  embedRoute,
  type TwakeSpaceConnection
} from '@linagora/twake-embed'
import { connectSpaceOverlay, type SpaceOverlay } from '@linagora/twake-mui'

const EMBED_ROOMS_PREFIX = '/embed/rooms/'

let connection: TwakeSpaceConnection | null = null

export function connectTwakeSpace(
  hostOrigins: readonly string[] = [],
  parent?: Window
): TwakeSpaceConnection | null {
  connection = connectToTwakeSpace({
    embedPrefix: EMBED_ROOMS_PREFIX,
    hostOrigins,
    parent
  })
  return connection
}

export function getTwakeSpace(): TwakeSpaceConnection | null {
  return connection
}

let pageClaims = 0

export function claimPage(): () => void {
  const space = connection
  if (space === null) return () => undefined
  pageClaims += 1
  if (pageClaims === 1) space.fillPage(true)
  let isReleased = false
  return () => {
    if (isReleased) return
    isReleased = true
    pageClaims -= 1
    if (pageClaims === 0) space.fillPage(false)
  }
}

export function watchConversationScroll(timeline: Element): () => void {
  return connection?.watchScroll(timeline) ?? (() => undefined)
}

export function openCallInTwakeSpace(
  href: string,
  meetUrl: string | null
): boolean {
  if (connection === null || meetUrl === null) return false
  const base = `${meetUrl.replace(/\/+$/, '')}/`
  if (!href.startsWith(base) || href.length === base.length) return false
  connection.openPip(href)
  return true
}

export function syncEmbedHistory(
  space: TwakeSpaceConnection,
  navigate: (to: string, options: { replace: true }) => void | Promise<void>
): () => void {
  const show = (roomId: string, path: string): void | Promise<void> =>
    navigate(embedRoute(EMBED_ROOMS_PREFIX, roomId) + path, { replace: true })
  return space.syncHistory({ onLoad: show, onNavigate: show })
}

export function connectChatOverlay(): SpaceOverlay | null {
  const space = connection
  if (space === null) return null
  const overlay = connectSpaceOverlay(space.reportOverlayRegion)
  return overlay === null ? null : offTheCall(overlay)
}

export function offTheCall(overlay: SpaceOverlay): SpaceOverlay {
  let isCleared = false
  const clear = (): void => {
    const body = overlay.getBody()
    if (body === null || isCleared) return
    isCleared = true
    body.replaceChildren()
  }
  overlay.subscribe(clear)
  clear()
  return {
    ...overlay,
    getBody: () => (pageClaims > 0 ? null : overlay.getBody())
  }
}
