import { useState } from 'react'

import { type AttachmentUpload } from '@/domain/attachment'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

type MediaInfo = Pick<AttachmentUpload, 'dimensions' | 'duration'>

/** The size of an image, null for one the browser cannot read. */
async function readImageInfo(file: File): Promise<MediaInfo> {
  try {
    const bitmap = await createImageBitmap(file)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return { dimensions, duration: null }
  } catch {
    return { dimensions: null, duration: null }
  }
}

/** The size and length of a video, from its metadata; nulls when unreadable. */
function readVideoInfo(file: File): Promise<MediaInfo> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    const done = (info: MediaInfo): void => {
      URL.revokeObjectURL(url)
      resolve(info)
    }
    video.onloadedmetadata = () => {
      done({
        dimensions:
          video.videoWidth > 0
            ? { width: video.videoWidth, height: video.videoHeight }
            : null,
        duration: Number.isFinite(video.duration)
          ? Math.round(video.duration * 1000)
          : null
      })
    }
    video.onerror = () => {
      done({ dimensions: null, duration: null })
    }
    video.src = url
  })
}

/** What every client needs to reserve the place of a media before loading it. */
function readMediaInfo(file: File): Promise<MediaInfo> {
  if (file.type.startsWith('image/')) return readImageInfo(file)
  if (file.type.startsWith('video/')) return readVideoInfo(file)
  return Promise.resolve({ dimensions: null, duration: null })
}

/**
 * Sends files picked, dropped or pasted, one after the other, in the room
 * or in a thread. `isSending` and `progress` (0 to 100 of the file going
 * up, null before the first byte) drive a progress bar; a failure goes to
 * `report` in words.
 */
export function useAttachmentSender(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void
): {
  send: (files: readonly File[]) => void
  isSending: boolean
  progress: number | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [pending, setPending] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)

  const sendOne = async (file: File): Promise<void> => {
    setProgress(null)
    const result = await app.sendAttachment(
      roomId,
      {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: new Uint8Array(await file.arrayBuffer()),
        ...(await readMediaInfo(file))
      },
      'pointer',
      threadId,
      ({ loaded, total }) => {
        setProgress(total > 0 ? Math.round((loaded / total) * 100) : null)
      }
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

  return { send, isSending: pending > 0, progress }
}
