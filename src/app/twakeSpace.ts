import {
  connectToTwakeSpace,
  embedRoute,
  type TwakeSpaceConnection
} from '@linagora/twake-embed'

/**
 * The contract between Twake Space and the app it frames (ADR 010,
 * DECISION.md D43), from `@linagora/twake-embed`: the history, the sign-in
 * and the overlay.
 */
export const EMBED_ROOMS_PREFIX = '/embed/rooms/'

let connection: TwakeSpaceConnection | null = null

/**
 * Connects once, at boot, to the origin of `TWAKE_SPACE_URL`. Null when the
 * app is not framed or the URL is unset: the app then runs on its own.
 */
export function connectTwakeSpace(
  twakeSpaceUrl: string | null,
  parent?: Window
): TwakeSpaceConnection | null {
  connection =
    twakeSpaceUrl === null
      ? null
      : connectToTwakeSpace({
          hostOrigins: [new URL(twakeSpaceUrl).origin],
          embedPrefix: EMBED_ROOMS_PREFIX,
          parent
        })
  return connection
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
