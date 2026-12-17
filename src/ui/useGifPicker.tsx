import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery
} from '@tanstack/react-query'
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import { GifPicker } from '@/ds/GifPicker/GifPicker'

import { useGifsOff } from './RoomGifsSection'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

const SEARCH_DELAY_MS = 300

export function useGifPicker(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void,
  reply?: { id: string | null; clear: () => void }
): {
  tab:
    | {
        label: string
        onSelect: () => void
        panel: (footer: ReactNode, close: () => void) => ReactElement
      }
    | undefined
  isSending: boolean
  progress: number | null
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [sending, setSending] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const gifs = app.gifs
  const isOff = useGifsOff(roomId)

  const { data: searchPlaceholder = null } = useQuery({
    queryKey: chatKeys.gifsPlaceholder(accountKey),
    enabled: gifs !== null,
    queryFn: async () => (await gifs?.searchPlaceholder()) ?? null,
    staleTime: Number.POSITIVE_INFINITY
  })
  const isEnabled = searchPlaceholder !== null && !isOff

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim())
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [query])

  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- The language is fixed for the session: no refetch when it changes
  const pages = useInfiniteQuery({
    queryKey: chatKeys.gifs(accountKey, search),
    enabled: isEnabled,
    placeholderData: keepPreviousData,
    initialPageParam: null as string | null,
    staleTime: 10 * 60 * 1000,
    queryFn: async ({ pageParam }) => {
      const page = await (search === ''
        ? gifs?.trending(pageParam, lang)
        : gifs?.search(search, pageParam, lang))
      if (!page) throw new Error('gifs')
      return page
    },
    getNextPageParam: last => last.next ?? undefined
  })

  const all = pages.data?.pages.flatMap(page => page.results) ?? []

  if (!gifs || !app.messages.sendGif || !isEnabled) {
    return { tab: undefined, isSending: false, progress: null }
  }
  const sendGif = app.messages.sendGif

  return {
    tab: {
      label: t('gif.title'),
      onSelect: () => {
        app.tracking.trackUiAction({
          name: 'gif_picker_opened',
          roomId,
          input: 'pointer'
        })
      },
      panel: (footer, close) => (
        <GifPicker
          label={t('gif.title')}
          footer={footer}
          searchPlaceholder={searchPlaceholder}
          query={query}
          onQueryChange={setQuery}
          gifs={all.map(gif => ({
            id: gif.id,
            previewUrl: gif.previewUrl,
            label: gif.title || t('gif.untitled')
          }))}
          isLoading={pages.isFetching}
          message={
            pages.isError
              ? t('gif.unavailable')
              : all.length === 0
                ? t('gif.none')
                : null
          }
          loadMoreLabel={t('gif.more')}
          onLoadMore={
            pages.hasNextPage
              ? () => {
                  void pages.fetchNextPage()
                }
              : null
          }
          onPick={id => {
            const gif = all.find(item => item.id === id)
            if (!gif) return
            close()
            report(null)
            setSending(count => count + 1)
            setProgress(null)
            const replyToId = reply?.id ?? null
            if (replyToId) reply?.clear()
            void sendGif(roomId, gif, {
              input: 'pointer',
              threadId,
              replyToId,
              onProgress: ({ loaded, total }) => {
                setProgress(
                  total > 0 ? Math.round((loaded / total) * 100) : null
                )
              }
            }).then(result => {
              setSending(count => count - 1)
              if (result.ok) return result
              if (result.error === 'expired') {
                void pages.refetch()
                report(t('gif.expired'))
              } else {
                report(
                  t('gif.failed', { reason: describeError(t, result.error) })
                )
              }
              return result
            })
          }}
        />
      )
    },
    isSending: sending > 0,
    progress
  }
}
