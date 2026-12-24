import { useLayoutEffect, useRef, useState } from 'react'

import { type IndexedMessage } from '@/domain/search'

const PAGE_SIZE = 20
const MAX_REQUESTS_A_PRESS = 5
const NO_PAGE: MessagePage = { messages: [], next: null }

export interface MessagePage {
  messages: readonly IndexedMessage[]
  next: string | null
}

interface Paging {
  key: unknown
  source: unknown
  count: number
  extra: readonly IndexedMessage[]
  next?: string | null
  isFetching: boolean
  hasFailed: boolean
}

export interface ShowMoreState {
  all: readonly IndexedMessage[]
  shown: readonly IndexedMessage[]
  next: string | null
  hasMore: boolean
  hasFailed: boolean
  showMore: () => Promise<MessagePage | null>
  reveal: (count: number) => void
}

const firstPaging = (key: unknown, source: unknown): Paging => ({
  key,
  source,
  count: PAGE_SIZE,
  extra: [],
  isFetching: false,
  hasFailed: false
})

export function mergeMessages(
  held: readonly IndexedMessage[],
  added: readonly IndexedMessage[]
): IndexedMessage[] {
  const byId = new Map(
    // The copy held wins: it has the edits, the server search does not
    [...added, ...held].map(message => [message.messageId, message])
  )
  return [...byId.values()].sort((a, b) => b.sentAt - a.sentAt)
}

// A page can hold only messages already on screen: one press goes past them
async function fetchUnknown(
  fetchPage: (after: string) => Promise<MessagePage>,
  after: string,
  held: readonly IndexedMessage[]
): Promise<MessagePage> {
  const known = new Set(held.map(message => message.messageId))
  let page = await fetchPage(after)
  const messages = [...page.messages]
  for (let asked = 1; asked < MAX_REQUESTS_A_PRESS; asked++) {
    if (!page.next || !page.messages.every(m => known.has(m.messageId))) break
    page = await fetchPage(page.next)
    messages.push(...page.messages)
  }
  return { messages, next: page.next }
}

// Stored during render, so that coming back to a former search starts over
function usePaging(
  key: unknown,
  source: unknown
): {
  paging: Paging
  update: (change: (current: Paging) => Partial<Paging>) => void
  isStale: () => boolean
} {
  const [stored, setStored] = useState(() => firstPaging(key, source))
  let paging = stored
  if (stored.key !== key) paging = firstPaging(key, source)
  // Another source: the count and pages held stay, its `next` token does not
  else if (stored.source !== source) {
    const { count, extra } = stored
    paging = { ...firstPaging(key, source), count, extra }
  }
  if (paging !== stored) setStored(paging)
  const latest = useRef({ key, source })
  useLayoutEffect(() => {
    latest.current = { key, source }
  })
  const update = (change: (current: Paging) => Partial<Paging>): void => {
    setStored(current =>
      current.key === key && current.source === source
        ? { ...current, ...change(current) }
        : current
    )
  }
  const isStale = (): boolean =>
    latest.current.key !== key || latest.current.source !== source
  return { paging, update, isStale }
}

/**
 * `key` names the search: another one starts again at the first 20 and drops
 * the pages still on their way.
 */
export function useShowMore(
  key: unknown,
  first: MessagePage | undefined,
  fetchPage: (after: string) => Promise<MessagePage>,
  {
    // False while `first` is being replaced: its `next` token is about to die
    canFetch = true,
    // Whose `next` tokens these are
    source = '',
    keep = (_message: IndexedMessage): boolean => true
  } = {}
): ShowMoreState {
  const { paging, update, isStale } = usePaging(key, source)

  const base = first ?? NO_PAGE
  const all = mergeMessages(base.messages, paging.extra).filter(keep)
  const next = paging.next === undefined ? base.next : paging.next
  const showMore = async (): Promise<MessagePage | null> => {
    if (all.length > paging.count) {
      update(() => ({ count: paging.count + PAGE_SIZE }))
      return null
    }
    if (next === null || paging.isFetching || !canFetch) return null
    update(() => ({ isFetching: true, hasFailed: false }))
    try {
      const page = await fetchUnknown(fetchPage, next, all)
      if (isStale()) return null
      update(current => ({
        count: all.length + PAGE_SIZE,
        extra: mergeMessages(current.extra, page.messages),
        next: page.next,
        isFetching: false
      }))
      return { messages: mergeMessages(all, page.messages), next: page.next }
    } catch {
      update(() => ({ isFetching: false, hasFailed: true }))
      return null
    }
  }

  return {
    all,
    shown: all.slice(0, paging.count),
    next,
    hasMore: all.length > paging.count || next !== null,
    hasFailed: paging.hasFailed,
    showMore,
    reveal: count => {
      update(current => ({ count: Math.max(current.count, count) }))
    }
  }
}
