import { useQuery } from '@tanstack/react-query'

import {
  blobSafeMimeType,
  isPlayableAudio,
  isPreviewable,
  type Attachment
} from '@/domain/attachment'

import { useChatApp } from './chatAppContext'

/**
 * The image of a message as a URL an <img> can show, decrypted in an
 * encrypted room. Undefined while loading; null for what is not an image, or
 * when it fails: the message then offers the file to download.
 */
export function useAttachmentPreview(
  roomId: string,
  messageId: string,
  attachment: Attachment | null
): string | null | undefined {
  const { app, accountKey } = useChatApp()
  // A voice message and an audio file too: their <audio> plays the
  // decrypted file (D54)
  const isImage =
    attachment !== null &&
    (isPreviewable(attachment) ||
      attachment.voice !== undefined ||
      isPlayableAudio(attachment))
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- The type of the file of a message never changes
  const { data, isError } = useQuery({
    // Under « media »: live updates do not refetch it (LiveUpdates)
    queryKey: ['media', accountKey, 'attachment', roomId, messageId],
    enabled: isImage,
    staleTime: Infinity,
    // ponytail: blob URLs are never revoked; fine for a session, revoke on
    // eviction if memory grows with long sessions
    gcTime: Infinity,
    queryFn: async () => {
      const result = await app.attachments.fetchAttachmentPreview(
        roomId,
        messageId
      )
      return result.ok
        ? URL.createObjectURL(
            new Blob([new Uint8Array(result.data)], {
              type: blobSafeMimeType(attachment?.mimeType ?? '')
            })
          )
        : null
    }
  })
  return isImage && !isError ? data : null
}
