import { useState } from 'react'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The size of an image file, null for any other file or one the browser cannot read. */
async function readImageDimensions(
  file: File
): Promise<{ width: number; height: number } | null> {
  if (!file.type.startsWith('image/')) return null
  try {
    const bitmap = await createImageBitmap(file)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return dimensions
  } catch {
    return null
  }
}

/**
 * Sends files picked, dropped or pasted, one after the other, in the room
 * or in a thread. `isSending` drives a progress bar; a failure goes to
 * `report` in words.
 */
export function useAttachmentSender(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void
): { send: (files: readonly File[]) => void; isSending: boolean } {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [pending, setPending] = useState(0)

  const sendOne = async (file: File): Promise<void> => {
    const result = await app.sendAttachment(
      roomId,
      {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: new Uint8Array(await file.arrayBuffer()),
        dimensions: await readImageDimensions(file)
      },
      'pointer',
      threadId
    )
    if (result.ok) return
    report(
      result.error === 'too_large'
        ? t('chat.tooLarge', { name: file.name })
        : result.error === 'room_not_ready'
          ? t('chat.notReady')
          : t('chat.sendFailed', { reason: result.error })
    )
  }

  const send = (files: readonly File[]): void => {
    if (files.length === 0) return
    report(null)
    setPending(count => count + files.length)
    void files
      .reduce(
        (previous, file) =>
          previous.then(() =>
            sendOne(file).finally(() => {
              setPending(count => count - 1)
            })
          ),
        Promise.resolve()
      )
      .catch(() => undefined)
  }

  return { send, isSending: pending > 0 }
}
