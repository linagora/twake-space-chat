import { useRef, useState, type ReactElement } from 'react'

import { inferMimeType, type AttachmentUpload } from '@/domain/attachment'
import { type Mention } from '@/domain/mention'
import { AttachmentDialog } from '@/ds/AttachmentDialog/AttachmentDialog'
import {
  type ComposerSuggestion,
  type ComposerTrigger
} from '@/ds/Composer/Composer'
import { findMentionQuery } from '@/ds/Composer/findMentionQuery'
import { OutgoingImage } from '@/ds/OutgoingImage/OutgoingImage'

import { EmojiPickerPanel } from './EmojiPickerPanel'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { readDraft } from './drafts'
import { pickedMentions } from './pickedMentions'
import { useI18n } from './useI18n'
import { useMemberSuggestions } from './useMemberSuggestions'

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
  const type = inferMimeType(file.name, file.type)
  if (type.startsWith('image/')) return readImageInfo(file)
  if (type.startsWith('video/')) return readVideoInfo(file)
  return Promise.resolve({ dimensions: null, duration: null })
}

/** A file the user picked and has not confirmed yet. */
interface StagedFile {
  file: File
  /** Of an image, to show it in the dialog. */
  previewUrl: string | null
  /** What the user had typed in the composer: it starts the caption. */
  draftText: string
}

function release(staged: StagedFile): void {
  if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
}

/**
 * Sends files picked, dropped or pasted, in the room or in a thread. Nothing
 * leaves before the user confirms them in `dialog`, all at once; the caption
 * goes with the last file, so that images sent together stay one album (D89). `isSending` and `progress` (0 to 100 of
 * the file going up, null before the first byte) drive a progress bar; an
 * image shows at once in `outgoing`, under its progress, until it is sent.
 * A failure goes to `report` in words.
 */
export function useAttachmentSender(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void,
  /** The composer: its text goes into the caption, then it is emptied. */
  draft: { key: string; clear: () => void },
  /** The reply in progress: the file answers it, then the reply ends. */
  reply?: { id: string | null; clear: () => void }
): {
  send: (files: readonly File[]) => void
  isSending: boolean
  progress: number | null
  dialog: ReactElement | null
  outgoing: ReactElement | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const suggestMembers = useMemberSuggestions(roomId)
  const triggers: ComposerTrigger[] = [
    {
      kind: 'mention',
      find: findMentionQuery,
      suggest: suggestMembers,
      label: t('chat.mentionSuggestions')
    }
  ]
  const [staged, setStaged] = useState<readonly StagedFile[]>([])
  const [pending, setPending] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  // The image going up now, from the file itself
  const [outgoingUrl, setOutgoingUrl] = useState<string | null>(null)
  // Uploads go one at a time: they share the progress bar
  const lastUpload = useRef<Promise<void>>(Promise.resolve())

  const sendOne = async (
    file: File,
    caption: string,
    captionMentions: Mention[],
    replyToId: string | null
  ): Promise<void> => {
    setProgress(null)
    const result = await app.attachments.sendAttachment(
      roomId,
      {
        name: file.name,
        mimeType: inferMimeType(file.name, file.type),
        data: new Uint8Array(await file.arrayBuffer()),
        caption,
        captionMentions,
        ...(await readMediaInfo(file))
      },
      {
        input: 'pointer',
        threadId,
        replyToId,
        onProgress: ({ loaded, total }) => {
          setProgress(total > 0 ? Math.round((loaded / total) * 100) : null)
        }
      }
    )
    if (result.ok) return
    report(
      result.error === 'too_large'
        ? t('chat.tooLarge', { name: file.name })
        : result.error === 'room_not_ready'
          ? t('chat.notReady')
          : t('chat.sendFailed', { reason: describeError(t, result.error) })
    )
  }

  const send = (files: readonly File[]): void => {
    if (files.length === 0) return
    report(null)
    // The first file of a batch takes the text typed before it
    const typed = staged.length === 0 ? readDraft(draft.key).trim() : ''
    const added = files.map((file, index) => ({
      file,
      previewUrl: file.type.startsWith('image/')
        ? URL.createObjectURL(file)
        : null,
      draftText: index === 0 ? typed : ''
    }))
    setStaged(current => [...current, ...added])
  }

  const [first] = staged

  const queue = (
    item: StagedFile,
    caption: string,
    mentions: Mention[],
    replyToId: string | null
  ): void => {
    setPending(count => count + 1)
    lastUpload.current = lastUpload.current
      .then(() => {
        setOutgoingUrl(item.previewUrl)
        return sendOne(item.file, caption, mentions, replyToId)
      })
      .catch(() => undefined)
      .finally(() => {
        // The message has its local echo by now
        setOutgoingUrl(null)
        release(item)
        setPending(count => count - 1)
      })
  }

  const confirm = (
    caption: string,
    picked: readonly ComposerSuggestion[]
  ): void => {
    if (staged.length === 0) return
    if (staged.some(item => item.draftText)) draft.clear()
    // Taken now: the reply may end before the upload starts. The first file
    // answers it, the caption goes with the last one
    const replyToId = reply?.id ?? null
    if (replyToId) reply?.clear()
    setStaged([])
    staged.forEach((item, index) => {
      const isLast = index === staged.length - 1
      queue(
        item,
        isLast ? caption : '',
        isLast ? pickedMentions(picked) : [],
        index === 0 ? replyToId : null
      )
    })
  }

  /** Nothing left to send by accident: the files not confirmed yet go too. */
  const cancel = (): void => {
    staged.forEach(release)
    setStaged([])
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
    })
  }

  return {
    send,
    isSending: pending > 0,
    progress,
    dialog: first ? (
      <AttachmentDialog
        // Files added while it is open join it; the caption stays
        title={
          staged.length > 1
            ? t('chat.sendFilesTitle', { smart_count: staged.length })
            : t('chat.sendFileTitle', { name: first.file.name })
        }
        imageSrcs={staged.flatMap(item =>
          item.previewUrl ? [item.previewUrl] : []
        )}
        placeholder={t('chat.caption')}
        attachLabel={t('chat.attach')}
        closeLabel={t('common.close')}
        sendLabel={t('common.send')}
        emoji={{
          buttonLabel: t('emoji.insert'),
          picker: onPick => (
            <EmojiPickerPanel
              label={t('emoji.picker')}
              labelFor={emoji => t('emoji.insertOne', { emoji })}
              onPick={onPick}
            />
          )
        }}
        onAttach={file => {
          send([file])
        }}
        initialCaption={first.draftText}
        triggers={triggers}
        onSend={confirm}
        onCancel={cancel}
      />
    ) : null,
    outgoing: outgoingUrl ? (
      <OutgoingImage
        src={outgoingUrl}
        label={t('chat.sendingFile')}
        progress={progress}
      />
    ) : null
  }
}
