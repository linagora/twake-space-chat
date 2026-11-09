/**
 * The part of the messages held for a room that an open conversation mounts.
 * The client keeps every message it received since the page loaded: a room
 * opened again after many visits would mount them all, slower each time. It
 * opens on the latest page, reaches back to what it must show (the first
 * unread, where the reader left, a linked message, the day gone to), and only
 * widens while the room stays open.
 */

/** Messages shown when a room opens, and added each time the reader goes up. */
export const TIMELINE_PAGE = 50

/** The window starts at the oldest message held: a page from the server shows as it comes. */
export const FROM_OLDEST: unique symbol = Symbol('from oldest')

/**
 * Where the window starts: the id of its first message, or the oldest held;
 * null until the room has messages.
 */
export type WindowStart = string | typeof FROM_OLDEST | null

export interface TimelineWindow<M, L> {
  messages: readonly M[]
  /** The lines among them: none older than the first message shown. */
  lines: readonly L[] | undefined
  /** Messages held above the first one shown. */
  hiddenAbove: number
  /** The start to keep: never later than the one given, so the window never shrinks. */
  start: WindowStart
}

/** What the window must show, when held. */
export interface WindowReach {
  /** Messages by id: the first unread, where the reader left, a linked one. */
  ids: readonly (string | null | undefined)[]
  /** A day gone to (`?date=`), epoch ms: its first message held. */
  since?: number | null
}

/**
 * The window over `messages` from `start`, widened to every message of
 * `reach` that is held. A start no longer held (another view, a message
 * gone) gives the latest page again.
 */
export function timelineWindowOf<
  M extends { id: string; sentAt: number },
  L extends { at: number }
>(
  messages: readonly M[],
  lines: readonly L[] | undefined,
  start: WindowStart,
  reach: WindowReach
): TimelineWindow<M, L> {
  const first = Math.min(
    startIndexOf(messages, start),
    sinceIndexOf(messages, reach.since ?? null),
    ...reach.ids.map(id => indexOf(messages, id))
  )
  const firstShown = messages[first]
  if (!firstShown) return { messages, lines, hiddenAbove: 0, start }
  if (first === 0) {
    return { messages, lines, hiddenAbove: 0, start: FROM_OLDEST }
  }
  return {
    messages: messages.slice(first),
    lines: lines?.filter(line => line.at >= firstShown.sentAt),
    hiddenAbove: first,
    start: firstShown.id
  }
}

/** The start one page further up, `hiddenAbove` messages being held above the window. */
export function olderStartOf(
  messages: readonly { id: string }[],
  hiddenAbove: number
): WindowStart {
  return messages[hiddenAbove - TIMELINE_PAGE]?.id ?? FROM_OLDEST
}

function startIndexOf(
  messages: readonly { id: string }[],
  start: WindowStart
): number {
  if (start === FROM_OLDEST) return 0
  const index = start === null ? -1 : messages.findIndex(m => m.id === start)
  return index >= 0 ? index : Math.max(0, messages.length - TIMELINE_PAGE)
}

/** The first message of the day or after it, or none (Infinity). */
function sinceIndexOf(
  messages: readonly { sentAt: number }[],
  since: number | null
): number {
  const index = since === null ? -1 : messages.findIndex(m => m.sentAt >= since)
  return index >= 0 ? index : Infinity
}

/** Where the message is, or nowhere (Infinity) when it is not held. */
function indexOf(
  messages: readonly { id: string }[],
  id: string | null | undefined
): number {
  const index = id ? messages.findIndex(m => m.id === id) : -1
  return index >= 0 ? index : Infinity
}
