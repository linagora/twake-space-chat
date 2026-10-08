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
  return {
    ...overlay,
    getBody: () => (pageClaims > 0 ? null : overlay.getBody())
  }
}
