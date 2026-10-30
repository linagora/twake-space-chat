import { useQuery } from '@tanstack/react-query'

import { type MediaMethod } from '@/application/ports/ChatRepository'
import { blobSafeMimeType } from '@/domain/attachment'

import { useChatApp } from './chatAppContext'
import { chatKeys, MEDIA_GC_MS } from './queries'

/**
 * A picture of the homeserver as a URL an <img> can show: the media is
 * authenticated, so it is fetched with the token and handed over as a blob.
 * Null while loading, without a picture, or when it fails.
 */
export function useMediaUrl(
  mxcUrl: string | null,
  size: number,
  method: MediaMethod = 'crop'
): string | null {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: chatKeys.mediaUrl(accountKey, mxcUrl, size, method),
    enabled: mxcUrl !== null,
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
  return data ?? null
}
