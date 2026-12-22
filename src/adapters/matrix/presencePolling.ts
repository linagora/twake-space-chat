export const POLL_MS = 15_000
export const KEEP_ONLINE_EVERY = 2
export const UNFOCUSED_EVERY = 4
export const PERIOD_MS = 60_000
export const PRIORITY_PERIOD_MS = 15_000
const MAX_WATCHED = 8
const MAX_PARALLEL = 3

export interface Watch {
  count: number
  priority: number
}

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

export function isDue(
  readAt: number | undefined,
  now: number,
  focused: boolean,
  priority: boolean
): boolean {
  const period = focused && priority ? PRIORITY_PERIOD_MS : PERIOD_MS
  return readAt === undefined || now - readAt >= period
}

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
