import { type ChatApp } from '@/app/createChatApp'
import { blobSafeMimeType, type Attachment } from '@/domain/attachment'
import { downloadName } from '@/domain/downloadName'

/**
 * Saves the file of a message on the device, decrypted if need be, under a
 * safe and complete name (`downloadName`, D759). Every « Download » of the
 * app goes through here: the viewers, the menu of a message, the selection
 * bar and the info of the room.
 */
export async function downloadAttachment(
  app: ChatApp,
  roomId: string,
  messageId: string,
  attachment: Attachment
): Promise<void> {
  const result = await app.attachments.openAttachment(
    roomId,
    messageId,
    'pointer'
  )
  if (!result.ok) return
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(result.data)], {
      type: blobSafeMimeType(attachment.mimeType)
    })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = downloadName(attachment.name, attachment.mimeType)
  link.click()
  URL.revokeObjectURL(url)
}
