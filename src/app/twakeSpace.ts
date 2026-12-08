import {
  connectToTwakeSpace,
  embedRoute,
  type TwakeSpaceConnection
} from '@linagora/twake-embed'
import { connectSpaceOverlay, type SpaceOverlay } from '@linagora/twake-mui'

/**
 * The contract between Twake Space and the app it frames (ADR 010,
 * DECISION.md D43), from `@linagora/twake-embed`: the history, the sign-in
 * and the overlay.
 */
const EMBED_ROOMS_PREFIX = '/embed/rooms/'

let connection: TwakeSpaceConnection | null = null

/**
 * Connects once, at boot. Null when the app is not framed: it then runs on
 * its own. Nothing is posted until Twake Space greets the frame: its origin
 * is the one of the greeting, not a setting of the app.
 */
export function connectTwakeSpace(
  parent?: Window
): TwakeSpaceConnection | null {
  connection = connectToTwakeSpace({
    embedPrefix: EMBED_ROOMS_PREFIX,
    parent
  })
  return connection
}

/** The connection made at boot, null off Twake Space. */
export function getTwakeSpace(): TwakeSpaceConnection | null {
  return connection
}

let pageClaims = 0

/**
 * Asks Twake Space for its whole page (`fillPage`, D47) until the function
 * it returns is called. A ring and a call may ask at once: the page goes
 * back once neither does. Nothing off Twake Space.
 */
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

/**
 * Tells Twake Space whether the conversation has left its oldest loaded
 * message, until the function it returns is called: Space folds its header
 * on a phone while it has (D900). The list is not reversed, so its
 * `scrollTop` says it, and a conversation that opens at its bottom with
 * more above folds at once. Nothing off Twake Space.
 */
export function watchConversationScroll(timeline: Element): () => void {
  return connection?.watchScroll(timeline) ?? (() => undefined)
}

/**
 * Opens a link to a room of Meet in the call window of Twake Space
 * (`openPip`), and says so: the link is then not followed. False off Twake
 * Space, or for a link that is not a room of the Meet of this deployment:
 * the link opens a new tab as usual. Twake Space checks the room against
 * its own Meet too.
 */
export function openCallInTwakeSpace(
  href: string,
  meetUrl: string | null
): boolean {
  if (connection === null || meetUrl === null) return false
  const base = `${meetUrl.replace(/\/+$/, '')}/`
  // Meet itself, without a room, opens a new tab as any link
  if (!href.startsWith(base) || href.length === base.length) return false
  connection.openPip(href)
  return true
}

/**
 * Leaves the history to Twake Space: `load` and `navigate` show a room in
 * place, with a replace. Returns the function that stops it.
 */
export function syncEmbedHistory(
  space: TwakeSpaceConnection,
  navigate: (to: string, options: { replace: true }) => void | Promise<void>
): () => void {
  const show = (roomId: string, path: string): void | Promise<void> =>
    navigate(embedRoute(EMBED_ROOMS_PREFIX, roomId) + path, { replace: true })
  return space.syncHistory({ onLoad: show, onNavigate: show })
}

/**
 * The overlay of Twake Space (D111), on which the dialogs cover its whole
 * page: null off Twake Space, or when it frames no overlay. Its body is null
 * while a call or a ring takes the page (`claimPage`), so that a dialog
 * opened then stays in the frame.
 */
export function connectChatOverlay(): SpaceOverlay | null {
  const space = connection
  if (space === null) return null
  const overlay = connectSpaceOverlay(space.reportOverlayRegion)
  return overlay === null ? null : offTheCall(overlay)
}

export function offTheCall(overlay: SpaceOverlay): SpaceOverlay {
  // Twake Space keeps the overlay when this frame reloads, and what a previous
  // frame drew there stays, its buttons wired to a page that is gone. Emptied
  // once, at once: before the region is reported (Twake Space would show the
  // dead dialog) and before this frame renders anything into it. Called once
  // per page (`main.tsx`), so the flag cannot wipe a dialog of this frame.
  let isCleared = false
  const clear = (): void => {
    const body = overlay.getBody()
    if (body === null || isCleared) return
    isCleared = true
    body.replaceChildren()
  }
  // Taken first: its notification runs before those of the app
  overlay.subscribe(clear)
  clear()
  return {
    ...overlay,
    getBody: () => (pageClaims > 0 ? null : overlay.getBody())
  }
}
