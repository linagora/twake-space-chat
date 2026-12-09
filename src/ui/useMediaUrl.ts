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

/**
 * A picture of the homeserver as a URL an <img> can show. With the media
 * worker in control, it is the media URL itself: the worker adds the token
 * and keeps the thumbnail (D528). Otherwise, or once that URL failed, the
 * media is fetched with the token and handed over as a blob. Null while
 * loading, without a picture, or when it fails.
 */
export function useMediaUrl(
  mxcUrl: string | null,
  size: number,
  method: MediaMethod = 'crop'
): string | null {
  return usePictureUrl(mxcUrl, size, method) ?? null
}

/** The original image. Undefined while loading, null if unavailable. */
export function useOriginalMediaUrl(
  mxcUrl: string | null
): string | null | undefined {
  return usePictureUrl(mxcUrl, undefined, 'crop')
}

function usePictureUrl(
  mxcUrl: string | null,
  size: number | undefined,
  method: MediaMethod
): string | null | undefined {
  const { app, accountKey } = useChatApp()
  const { data: origin } = useQuery({
    queryKey: chatKeys.mediaOrigin(accountKey),
    staleTime: Infinity,
    queryFn: async () =>
      (await app.attachments.fetchMediaAuth())?.homeserverUrl ?? null
  })
  useSyncExternalStore(subscribeStreamFailures, streamFailureVersion)
  const streamUrl =
    mxcUrl && size !== undefined && origin && canStreamMedia()
      ? thumbnailMediaUrl(origin, mxcUrl, size, method)
      : null
  const isStreamed = streamUrl !== null && !isStreamFailed(streamUrl)
  const { data } = useQuery({
    queryKey: chatKeys.mediaUrl(accountKey, mxcUrl, size, method),
    // Not before the homeserver is known: it would download what streams
    enabled: mxcUrl !== null && origin !== undefined && !isStreamed,
    // A picture does not change; its blob URL is revoked with the query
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
  return isStreamed ? streamUrl : data
}
