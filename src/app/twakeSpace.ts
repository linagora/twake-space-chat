import {
  connectToTwakeSpace,
  embedRoute,
  parseHostMessage,
  THEME_MESSAGE,
  type TwakeSpaceConnection
} from '@linagora/twake-embed'

/**
 * The contract between Twake Space and the app it frames (ADR 010,
 * DECISION.md D43), from `@linagora/twake-embed`: the history, the sign-in
 * and the overlay.
 */
export const EMBED_ROOMS_PREFIX = '/embed/rooms/'

let connection: TwakeSpaceConnection | null = null

export type SpaceTheme = 'light' | 'dark'

let spaceTheme: SpaceTheme | null = null
const themeListeners = new Set<() => void>()
let stopThemes: AbortController | null = null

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
  stopThemes?.abort()
  spaceTheme = null
  if (connection !== null)
    listenToSpaceTheme(connection, parent ?? window.parent)
  return connection
}

/**
 * The theme of Twake Space's page (`twake-space:theme`), sent with each
 * greeting and on each change (D69). Kept from boot: it may come before the
 * screen listens. `twake-embed` reads the greeting first and sets the origin
 * of the host.
 */
function listenToSpaceTheme(space: TwakeSpaceConnection, parent: Window): void {
  stopThemes = new AbortController()
  window.addEventListener(
    'message',
    event => {
      if (event.source !== parent || event.origin !== space.hostOrigin()) return
      const message = parseHostMessage(event.data)
      if (message?.type !== THEME_MESSAGE || message.theme === spaceTheme)
        return
      spaceTheme = message.theme
      for (const listener of themeListeners) listener()
    },
    { signal: stopThemes.signal }
  )
}

/** The last theme Twake Space sent, null off Twake Space or before it does */
export function getSpaceTheme(): SpaceTheme | null {
  return spaceTheme
}

/** For `useSyncExternalStore`: returns the function that stops listening */
export function subscribeSpaceTheme(listener: () => void): () => void {
  themeListeners.add(listener)
  return () => themeListeners.delete(listener)
}

/** The connection made at boot, null off Twake Space. */
export function getTwakeSpace(): TwakeSpaceConnection | null {
  return connection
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
