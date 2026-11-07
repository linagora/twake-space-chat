import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type Attachment } from '@/domain/attachment'
import { ImageViewer } from '@/ds/ImageViewer/ImageViewer'

import { useChatApp } from './chatAppContext'
import { downloadAttachment } from './downloadAttachment'
import { chatKeys, MEDIA_GC_MS } from './queries'
import { useI18n } from './useI18n'

/**
 * A PDF of a message in the viewer, shown by the browser from the file,
 * decrypted in an encrypted room.
 */
export function RoomPdfViewer({
  roomId,
  messageId,
  attachment,
  onClose
}: {
  roomId: string
  messageId: string
  attachment: Attachment
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: chatKeys.mediaPdf(accountKey, roomId, messageId),
    staleTime: Infinity,
    gcTime: MEDIA_GC_MS,
    queryFn: async () => {
      const result = await app.attachments.fetchAttachmentPreview(
        roomId,
        messageId
      )
      // Typed PDF whatever the sender said: the browser's viewer shows it,
      // whose scripts never reach the page
      // #toolbar=0: the viewer has its own header and download
      return result.ok
        ? `${URL.createObjectURL(
            new Blob([new Uint8Array(result.data)], {
              type: 'application/pdf'
            })
          )}#toolbar=0`
        : null
    }
  })
  const { name } = attachment
  return (
    <ImageViewer
      // Undefined while it downloads, null when it failed
      src={data}
      alt={name}
      isDocument
      title={name}
      downloadLabel={t('chat.download', { name })}
      closeLabel={t('common.close')}
      loadingLabel={t('common.loading')}
      onDownload={() => {
        void downloadAttachment(app, roomId, messageId, attachment)
      }}
      onClose={onClose}
    />
  )
}
