import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { type Gifs } from '@/application/ports/Gifs'
import { GifPicker } from '@/ds/GifPicker/GifPicker'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

const SEARCH_DELAY_MS = 300

/**
 * The previews as blob: URLs (D63): fetched with `fetchFile` (connect-src
 * allows the proxy, img-src does not), revoked when the picker closes, when a
 * result leaves the list and when the hook unmounts. A preview that fails has
 * no URL: its item shows without picture.
 */
function usePreviewUrls(
  gifs: Gifs | null,
  items: readonly { id: string; previewUrl: string }[],
  isOpen: boolean
): Readonly<Record<string, string>> {
  const [urls, setUrls] = useState<Readonly<Record<string, string>>>({})
  const live = useRef(new Map<string, string>())
  const pending = useRef(new Set<string>())
  const wanted = useRef(new Set<string>())
  const key = isOpen ? items.map(item => item.id).join(' ') : ''

  useEffect(() => {
    wanted.current = new Set(isOpen ? items.map(item => item.id) : [])
    let changed = false
    for (const [id, url] of live.current) {
      if (wanted.current.has(id)) continue
      URL.revokeObjectURL(url)
      live.current.delete(id)
      changed = true
    }
    if (changed) setUrls(Object.fromEntries(live.current))
    if (!gifs) return
    for (const item of items) {
      if (!wanted.current.has(item.id)) continue
      if (live.current.has(item.id) || pending.current.has(item.id)) continue
      pending.current.add(item.id)
      void gifs.fetchFile(item.previewUrl).then(result => {
        pending.current.delete(item.id)
        if (!result.ok || !wanted.current.has(item.id)) return result
        live.current.set(
          item.id,
          URL.createObjectURL(
            new Blob([new Uint8Array(result.file.data)], {
              type: result.file.mimeType
            })
          )
        )
        setUrls(Object.fromEntries(live.current))
        return result
      })
    }
    // `key` stands for the list of items
  }, [gifs, key])

  useEffect(() => {
    const urlsOfHook = live.current
    const wantedRef = wanted
    return () => {
      wantedRef.current = new Set()
      for (const url of urlsOfHook.values()) URL.revokeObjectURL(url)
      urlsOfHook.clear()
    }
  }, [])

  return urls
}

/**
 * The « GIF » button of the composer (D63): a picker of trending GIFs, then
 * the results of the search, all through twake-common-proxy. The GIF picked is sent as an
 * image in the room, or in the thread. The button is absent without the proxy, or
 * when it has GIFs off.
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

  const { data: searchPlaceholder = null } = useQuery({
    queryKey: ['gifsPlaceholder', accountKey],
    enabled: gifs !== null,
    queryFn: async () => (await gifs?.searchPlaceholder()) ?? null,
    staleTime: Number.POSITIVE_INFINITY
  })
  const isEnabled = searchPlaceholder !== null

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
    initialPageParam: null as string | null,
    // The URLs expire within one or two hours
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
  const previews = usePreviewUrls(gifs, all, isOpen)

  if (!gifs || !app.sendGif || searchPlaceholder === null) {
    return { button: undefined, dialog: null }
  }
  const sendGif = app.sendGif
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
        searchPlaceholder={searchPlaceholder}
        query={query}
        onQueryChange={setQuery}
        gifs={all.map(gif => ({
          id: gif.id,
          previewUrl: previews[gif.id] ?? null,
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
