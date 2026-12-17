import { BOT_ID_PATTERN } from './botCommand'
import { isAfterDeletion, type DeletedChats } from './deletedChats'

export interface RoomEvent {
  id: string
  at: number
  kind: 'created' | 'renamed' | 'invited' | 'joined' | 'left' | 'removed'
  actorId: string
  actorName: string
  targetId?: string
  targetName?: string
  name?: string
}

export type EventLine = Omit<RoomEvent, 'kind'> & {
  kind: RoomEvent['kind'] | 'added'
}

export type RoomLine =
  | EventLine
  | { id: string; at: number; kind: 'group'; lines: readonly EventLine[] }
  | { id: string; at: number; kind: 'identity'; name: string }

const FOLD_MIN = 3

const BRIDGE_ID_PATTERN = /^@twakespace(:|$)/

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
    if (line.kind === 'created') lines.push(line)
    else run.push(line)
  }
  flush()
  return lines
}

export function newestShownAt(
  messages: readonly { sentAt: number }[],
  lines: readonly { at: number }[] = []
): number | null {
  const times = [messages.at(-1)?.sentAt, lines.at(-1)?.at].filter(
    time => time !== undefined
  )
  return times.length === 0 ? null : Math.max(...times)
}

export function mergeLines(
  lines: readonly RoomLine[] = [],
  extra: readonly RoomLine[]
): RoomLine[] {
  return extra.length === 0
    ? [...lines]
    : [...lines, ...extra].sort((a, b) => a.at - b.at)
}
