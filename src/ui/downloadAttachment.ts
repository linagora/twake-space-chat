import { type ChatApp } from '@/app/createChatApp'
import { blobSafeMimeType, type Attachment } from '@/domain/attachment'
import { downloadName } from '@/domain/downloadName'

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
