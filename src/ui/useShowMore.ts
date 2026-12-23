import { useLayoutEffect, useRef, useState } from 'react'

import { type IndexedMessage } from '@/domain/search'

const PAGE_SIZE = 20

export interface MessagePage {
  messages: readonly IndexedMessage[]
  next: string | null
}

interface Paging {
  key: unknown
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
}

const firstPaging = (key: unknown): Paging => ({
  key,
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
    [...held, ...added].map(message => [message.messageId, message])
  )
  return [...byId.values()].sort((a, b) => b.sentAt - a.sentAt)
}

/**
 * `key` names the search: another one starts again at the first 20 and drops
 * the pages still on their way.
 */
export function useShowMore(
  key: unknown,
  first: MessagePage | undefined,
  fetchPage: (after: string) => Promise<MessagePage>,
  // False while `first` is being replaced: its `next` token is about to die
  canFetch = true
): ShowMoreState {
  const [stored, setStored] = useState(() => firstPaging(key))
  const paging = stored.key === key ? stored : firstPaging(key)
  // Stored during render, so that coming back to a former search starts over
  if (stored.key !== key) setStored(paging)
  const latestKey = useRef(key)
  useLayoutEffect(() => {
    latestKey.current = key
  })

  const all = mergeMessages(first?.messages ?? [], paging.extra)
  const next = paging.next === undefined ? (first?.next ?? null) : paging.next
  const update = (change: (current: Paging) => Partial<Paging>): void => {
    setStored(current =>
      current.key === key ? { ...current, ...change(current) } : current
    )
  }

  const showMore = async (): Promise<MessagePage | null> => {
    if (all.length > paging.count) {
      update(() => ({ count: paging.count + PAGE_SIZE }))
      return null
    }
    if (next === null || paging.isFetching || !canFetch) return null
    update(() => ({ isFetching: true, hasFailed: false }))
    try {
      const page = await fetchPage(next)
      if (latestKey.current !== key) return null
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
    showMore
  }
}
