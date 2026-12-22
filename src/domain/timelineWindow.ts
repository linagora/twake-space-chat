export const TIMELINE_PAGE = 50

export const FROM_OLDEST: unique symbol = Symbol('from oldest')

export type WindowStart = string | typeof FROM_OLDEST | null

export interface TimelineWindow<M, L> {
  messages: readonly M[]
  lines: readonly L[] | undefined
  hiddenAbove: number
  start: WindowStart
}

export interface WindowReach {
  ids: readonly (string | null | undefined)[]
  since?: number | null
}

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

function sinceIndexOf(
  messages: readonly { sentAt: number }[],
  since: number | null
): number {
  const index = since === null ? -1 : messages.findIndex(m => m.sentAt >= since)
  return index >= 0 ? index : Infinity
}

function indexOf(
  messages: readonly { id: string }[],
  id: string | null | undefined
): number {
  const index = id ? messages.findIndex(m => m.id === id) : -1
  return index >= 0 ? index : Infinity
}
