import { BOT_ID_PATTERN } from './botCommand'
import { isAfterDeletion, type DeletedChats } from './deletedChats'

/** What happened in a room, as the adapter reads it from its state events. */
export interface RoomEvent {
  id: string
  /** Epoch milliseconds. */
  at: number
  kind: 'created' | 'renamed' | 'invited' | 'joined' | 'left' | 'removed'
  actorId: string
  actorName: string
  /** The member concerned, absent for `created` and `renamed`. */
  targetId?: string
  targetName?: string
  /** The new name, for `renamed`. */
  name?: string
}

/** One change of a room, as a line. */
export type EventLine = Omit<RoomEvent, 'kind'> & {
  kind: RoomEvent['kind'] | 'added'
}

/**
 * A line between the messages: one change, a run of them folded, or the new
 * security keys of a member (D292, placed once where it first showed).
 */
export type RoomLine =
  | EventLine
  | { id: string; at: number; kind: 'group'; lines: readonly EventLine[] }
  | { id: string; at: number; kind: 'identity'; name: string }

/** A run of this many lines or more folds into one (D101: bursts of the bridge). */
const FOLD_MIN = 3

/** The bridge of Twake Space (D101). */
const BRIDGE_ID_PATTERN = /^@twakespace(:|$)/

/**
 * Who a conversation does not open on: the listener of the suggestions
 * (D102), the side service of the calls, the bots (D27) and the bridge of
 * Space.
 */
function isQuiet(
  userId: string | undefined,
  quietIds: readonly (string | null)[]
): boolean {
  return (
    userId !== undefined &&
    (quietIds.includes(userId) ||
      BOT_ID_PATTERN.test(userId) ||
      BRIDGE_ID_PATTERN.test(userId))
  )
}

/**
 * The lines to draw among messages sent at `messageTimes` (sorted): none for
 * the quiet, none before the deletion of the chat (D186). An invitation
 * accepted at once is one « added »; a run of `FOLD_MIN` lines or more, with
 * no message in between, folds into one group.
 */
export function toRoomLines(
  events: readonly RoomEvent[],
  messageTimes: readonly number[],
  quietIds: string | null | readonly (string | null)[],
  deleted: DeletedChats,
  roomId: string
): RoomLine[] {
  const quiet = [quietIds].flat()
  const kept = events.filter(
    event =>
      isAfterDeletion(deleted, roomId, event.at) &&
      !isQuiet(event.actorId, quiet) &&
      !isQuiet(event.targetId, quiet)
  )
  const merged: EventLine[] = []
  for (const event of kept) {
    const previous = merged.at(-1)
    if (
      event.kind === 'joined' &&
      previous?.kind === 'invited' &&
      previous.targetId === event.targetId
    ) {
      merged[merged.length - 1] = { ...previous, kind: 'added' }
    } else if (
      event.kind === 'joined' &&
      previous?.kind === 'created' &&
      previous.actorId === event.targetId
    ) {
      // The creator joins their own room: part of creating it
    } else merged.push(event)
  }
  const lines: RoomLine[] = []
  let run: EventLine[] = []
  const flush = (): void => {
    const [first] = run
    if (first && run.length >= FOLD_MIN) {
      lines.push({
        id: `${first.id}+`,
        at: first.at,
        kind: 'group',
        lines: run
      })
    } else lines.push(...run)
    run = []
  }
  for (const line of merged) {
    const last = run.at(-1)
    if (
      line.kind === 'created' ||
      (last !== undefined &&
        messageTimes.some(time => time > last.at && time <= line.at))
    )
      flush()
    // The creation stands alone
    if (line.kind === 'created') lines.push(line)
    else run.push(line)
  }
  flush()
  return lines
}

/**
 * The server time of the newest thing a conversation shows: its latest
 * message or line, whichever is later; null when it shows nothing.
 */
export function newestShownAt(
  messages: readonly { sentAt: number }[],
  lines: readonly { at: number }[] = []
): number | null {
  const times = [messages.at(-1)?.sentAt, lines.at(-1)?.at].filter(
    time => time !== undefined
  )
  return times.length === 0 ? null : Math.max(...times)
}

/** The lines among which the messages are drawn, in order of time. */
export function mergeLines(
  lines: readonly RoomLine[] = [],
  extra: readonly RoomLine[]
): RoomLine[] {
  return extra.length === 0
    ? [...lines]
    : [...lines, ...extra].sort((a, b) => a.at - b.at)
}
