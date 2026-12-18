import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { type MediaMethod } from '@/application/ports/ChatRepository'
import { blobSafeMimeType } from '@/domain/attachment'
import { thumbnailMediaUrl } from '@/domain/mediaUrl'

import { useChatApp } from './chatAppContext'
import {
  canStreamMedia,
  isStreamFailed,
  streamFailureVersion,
  subscribeStreamFailures
} from './mediaWorker'
import { chatKeys, MEDIA_GC_MS } from './queries'

export function useMediaUrl(
  mxcUrl: string | null,
  size: number,
  method: MediaMethod = 'crop'
): string | null {
  const { app, accountKey } = useChatApp()
  const { data: origin } = useQuery({
    queryKey: chatKeys.mediaOrigin(accountKey),
    staleTime: Infinity,
    queryFn: async () =>
      (await app.attachments.fetchMediaAuth())?.homeserverUrl ?? null
  })
  useSyncExternalStore(subscribeStreamFailures, streamFailureVersion)
  const streamUrl =
    mxcUrl && origin && canStreamMedia()
      ? thumbnailMediaUrl(origin, mxcUrl, size, method)
      : null
  const isStreamed = streamUrl !== null && !isStreamFailed(streamUrl)
  const { data } = useQuery({
    queryKey: chatKeys.mediaUrl(accountKey, mxcUrl, size, method),
    enabled: mxcUrl !== null && origin !== undefined && !isStreamed,
    staleTime: Infinity,
    gcTime: MEDIA_GC_MS,
    queryFn: async () => {
      const media = mxcUrl
        ? await app.attachments.fetchMedia(mxcUrl, size, method)
        : null
      return media
        ? URL.createObjectURL(
            new Blob([new Uint8Array(media.data)], {
              type: blobSafeMimeType(media.mimeType)
            })
          )
        : null
    }
  })
  return isStreamed ? streamUrl : (data ?? null)
}
