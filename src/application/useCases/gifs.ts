import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type Gifs } from '@/application/ports/Gifs'
import { type UploadProgress } from '@/domain/attachment'
import { type Gif } from '@/domain/gif'
import { type Result } from '@/domain/result'

import {
  type SendAttachment,
  type SendAttachmentUseCaseError
} from './attachments'

export type SendGifError =
  'expired' | 'download_failed' | SendAttachmentUseCaseError

export type SendGif = (
  roomId: string,
  gif: Gif,
  input: InputMethod,
  threadId?: string | null,
  onProgress?: (progress: UploadProgress) => void
) => Promise<Result<SendGifError>>

const EXTENSIONS: Record<string, string> = {
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg'
}

/**
 * The GIF is downloaded through the proxy and sent as any image (uploaded to the
 * media repository, encrypted in an encrypted room): receivers never call
 * anyone (D63). Tracks the pick, never what was searched.
 */
export function makeSendGif(deps: {
  gifs: Gifs
  sendAttachment: SendAttachment
  analytics: Analytics
}): SendGif {
  const { gifs, sendAttachment, analytics } = deps

  return async (roomId, gif, input, threadId = null, onProgress) => {
    analytics.track({ name: 'gif_sent', roomId, input })
    const downloaded = await gifs.fetchFile(gif.url)
    if (!downloaded.ok) {
      analytics.track({
        name: 'gif_download_failed',
        roomId,
        errorCode: downloaded.error
      })
      return downloaded
    }
    const { data, mimeType } = downloaded.file
    return sendAttachment(
      roomId,
      {
        name: `${gif.title.trim() || 'GIF'}.${EXTENSIONS[mimeType] ?? 'gif'}`,
        mimeType,
        data,
        dimensions:
          gif.width > 0 && gif.height > 0
            ? { width: gif.width, height: gif.height }
            : null
      },
      input,
      threadId,
      onProgress
    )
  }
}
