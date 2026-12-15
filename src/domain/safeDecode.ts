import { ignoreExpected } from './expected'
/**
 * The text a percent-encoded `text` stands for; null when one of its escapes
 * does not decode (`%E0`, `%`), where `decodeURIComponent` throws a URIError.
 * An address or a link is written by whoever sends it: a broken escape names
 * nothing, and must never crash a render (#1446).
 *
 * Used by: parsePermalink, the route ids of RoomsScreen, RoomList, AppFrame,
 * NotificationsWatcher and useShortcutKeys, roomIdOfPath, mentionContent.
 */
export function safeDecode(text: string): string | null {
  try {
    return decodeURIComponent(text)
  } catch (error) {
    ignoreExpected(error, 'a broken escape names nothing')
    return null
  }
}
