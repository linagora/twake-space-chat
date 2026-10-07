import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { GifPicker } from '@/ds/GifPicker/GifPicker'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

const SEARCH_DELAY_MS = 300

/**
 * The « GIF » button of the composer (D63): a picker of trending GIFs, then
 * the results of the search, all through ToM. The GIF picked is sent as an
 * image in the room, or in the thread. The button is absent without ToM, or
 * when ToM has GIFs off.
 */
export function useGifPicker(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void
): {
  button: { label: string; onClick: () => void } | undefined
  dialog: ReactElement | null
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const gifs = app.gifs

  const { data: isEnabled = false } = useQuery({
    queryKey: ['gifsEnabled', accountKey],
    enabled: gifs !== null,
    queryFn: () => gifs?.isEnabled() ?? false,
    staleTime: Number.POSITIVE_INFINITY
  })

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim())
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [query])

  const pages = useInfiniteQuery({
    queryKey: ['gifs', accountKey, search],
    enabled: isOpen && isEnabled,
    initialPageParam: 1,
    // The URLs are signed for an hour
    staleTime: 10 * 60 * 1000,
    queryFn: async ({ pageParam }) => {
      const page = await (search === ''
        ? gifs?.trending(pageParam, lang)
        : gifs?.search(search, pageParam, lang))
      if (!page) throw new Error('gifs')
      return page
    },
    getNextPageParam: last => last.nextPage ?? undefined
  })

  if (!gifs || !app.sendGif || !isEnabled) {
    return { button: undefined, dialog: null }
  }
  const sendGif = app.sendGif
  const all = pages.data?.pages.flatMap(page => page.results) ?? []
  const close = (): void => {
    setIsOpen(false)
    setError(null)
  }

  return {
    button: {
      label: t('gif.open'),
      onClick: () => {
        app.trackUiAction({
          name: 'gif_picker_opened',
          roomId,
          input: 'pointer'
        })
        setIsOpen(true)
      }
    },
    dialog: isOpen ? (
      <GifPicker
        title={t('gif.title')}
        closeLabel={t('common.close')}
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
        error={error}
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
          setError(null)
          report(null)
          void sendGif(roomId, gif, 'pointer', threadId).then(result => {
            if (result.ok) {
              close()
            } else if (result.error === 'expired') {
              // The signature ran out: search again, then pick again
              void pages.refetch()
              setError(t('gif.expired'))
            } else {
              close()
              report(t('gif.failed', { reason: result.error }))
            }
            return result
          })
        }}
        onClose={close}
      />
    ) : null
  }
}
