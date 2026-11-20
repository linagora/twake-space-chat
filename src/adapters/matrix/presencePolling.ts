// Sliding sync carries no presence, and a second /sync on the device would
// take its to-device messages (verification, room keys) away from the
// sliding sync: the people shown are read again instead (D474, Dxxx)
export const POLL_MS = 15_000
/** A tick says the user online every other time: Synapse keeps it a minute. */
export const KEEP_ONLINE_EVERY = 2
/** Without the focus, only every fourth tick reads: once a minute. */
export const UNFOCUSED_EVERY = 4
/** A person is read once a minute at most; a priority one, with the focus, every tick. */
export const PERIOD_MS = 60_000
export const PRIORITY_PERIOD_MS = 15_000
/** The own status is read from the server again after this long. */
export const OWN_REREAD_MS = 5 * 60_000
/** A tab that gets the focus reads it again unless it was read this recently. */
export const OWN_FRESH_MS = 30_000
const MAX_WATCHED = 8
const MAX_PARALLEL = 3

/** How many screens show a person, and how many of them ask for priority. */
export interface Watch {
  count: number
  priority: number
}

/**
 * The people read: the last MAX_WATCHED shown, the priority ones first (they
 * are never evicted by the others). The user is no person shown: the class
 * keeps their status.
 */
export function watchedPeople(
  shown: ReadonlyMap<string, Watch>,
  own: string | null
): string[] {
  const ids = [...shown.keys()].filter(id => id !== own)
  const priority = ids.filter(id => (shown.get(id)?.priority ?? 0) > 0)
  const others = ids.filter(id => !priority.includes(id))
  const room = MAX_WATCHED - priority.length
  return [
    ...others.slice(Math.max(others.length - room, 0)),
    ...priority
  ].slice(-MAX_WATCHED)
}

/** Not read since a period: a read by a screen counts as the poll's. */
export function isDue(
  readAt: number | undefined,
  now: number,
  focused: boolean,
  priority: boolean
): boolean {
  const period = focused && priority ? PRIORITY_PERIOD_MS : PERIOD_MS
  return readAt === undefined || now - readAt >= period
}

/** `task` on each id, MAX_PARALLEL at a time: a slow answer holds only its own slot. */
export async function inParallel(
  ids: string[],
  task: (id: string) => Promise<void>
): Promise<void> {
  const queue = [...ids]
  const worker = async (): Promise<void> => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      await task(id)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(MAX_PARALLEL, queue.length) }, worker)
  )
}
