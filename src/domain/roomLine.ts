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

/** A line between the messages: one change, or a run of them folded. */
export type RoomLine =
  | (Omit<RoomEvent, 'kind'> & { kind: RoomEvent['kind'] | 'added' })
  | { id: string; at: number; kind: 'group'; lines: readonly RoomLine[] }

/** A run of this many lines or more folds into one (D101: bursts of the bridge). */
const FOLD_MIN = 3

/** The bridge of Twake Space (D101). */
const BRIDGE_ID_PATTERN = /^@twakespace(:|$)/

/**
 * Who a conversation does not open on: the listener of the suggestions
 * (D102), the bots (D27) and the bridge of Space.
 */
function isQuiet(
  userId: string | undefined,
  listenerId: string | null
): boolean {
  return (
    userId !== undefined &&
    (userId === listenerId ||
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
  listenerId: string | null,
  deleted: DeletedChats,
  roomId: string
): RoomLine[] {
  const kept = events.filter(
    event =>
      isAfterDeletion(deleted, roomId, event.at) &&
      !isQuiet(event.actorId, listenerId) &&
      !isQuiet(event.targetId, listenerId)
  )
  const merged: RoomLine[] = []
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
  let run: RoomLine[] = []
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
