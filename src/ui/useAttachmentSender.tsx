import { useQueryClient } from '@tanstack/react-query'
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from 'react'

import {
  computeAttachmentKind,
  inferMimeType,
  thumbnailSize,
  type AttachmentUpload
} from '@/domain/attachment'
import { fitPreview } from '@/domain/format'
import { mentionPattern, type Mention } from '@/domain/mention'
import { AttachmentDialog } from '@/ds/AttachmentDialog/AttachmentDialog'
import {
  type ComposerSuggestion,
  type ComposerTrigger
} from '@/ds/Composer/Composer'
import { findMentionQuery } from '@/ds/Composer/findMentionQuery'
import { OutgoingAttachment } from '@/ds/OutgoingAttachment/OutgoingAttachment'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { readDraft, readDraftPicked } from './drafts'
import { formatFileSize } from './format'
import { EmojiPickerPanel } from './lazyPanels'
import { pickedMentions } from './pickedMentions'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useMemberSuggestions } from './useMemberSuggestions'

type MediaInfo = Pick<AttachmentUpload, 'dimensions' | 'duration' | 'thumbnail'>

/** A JPEG of the image or video frame, as small as `thumbnailSize` says; null if none is needed. */
async function makeThumbnail(
  source: ImageBitmap | HTMLVideoElement,
  file: File,
  dimensions: { width: number; height: number }
): Promise<MediaInfo['thumbnail']> {
  const size = thumbnailSize(
    { mimeType: inferMimeType(file.name, file.type), size: file.size },
    dimensions
  )
  if (!size) return null
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  canvas.getContext('2d')?.drawImage(source, 0, 0, size.width, size.height)
  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(resolve, 'image/jpeg', 0.8)
  })
  return blob
    ? { data: new Uint8Array(await blob.arrayBuffer()), ...size }
    : null
}

/** The size of an image, null for one the browser cannot read. */
async function readImageInfo(file: File): Promise<MediaInfo> {
  try {
    const bitmap = await createImageBitmap(file)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    const thumbnail = await makeThumbnail(bitmap, file, dimensions)
    bitmap.close()
    return { dimensions, duration: null, thumbnail }
  } catch {
    return { dimensions: null, duration: null, thumbnail: null }
  }
}

/** The size and length of a video, from its metadata; nulls when unreadable. */
function readVideoInfo(file: File): Promise<MediaInfo> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const done = (info: MediaInfo): void => {
      URL.revokeObjectURL(url)
      resolve(info)
    }
    // The first frame is there at `loadeddata`
    video.preload = 'auto'
    video.onloadeddata = () => {
      const dimensions =
        video.videoWidth > 0
          ? { width: video.videoWidth, height: video.videoHeight }
          : null
      const duration = Number.isFinite(video.duration)
        ? Math.round(video.duration * 1000)
        : null
      void (async () => {
        const thumbnail = dimensions
          ? await makeThumbnail(video, file, dimensions).catch(() => null)
          : null
        done({ dimensions, duration, thumbnail })
      })()
    }
    video.onerror = () => {
      done({ dimensions: null, duration: null, thumbnail: null })
    }
    video.src = url
  })
}

/** What every client needs to reserve the place of a media before loading it. */
function readMediaInfo(file: File): Promise<MediaInfo> {
  const type = inferMimeType(file.name, file.type)
  if (type.startsWith('image/')) return readImageInfo(file)
  if (type.startsWith('video/')) return readVideoInfo(file)
  return Promise.resolve({ dimensions: null, duration: null, thumbnail: null })
}

/** A file the user picked and has not confirmed yet. */
interface StagedFile {
  file: File
  /** Of an image or a video, to show it in the dialog and while it goes up. */
  previewUrl: string | null
  /** What the user had typed in the composer: it starts the caption. */
  draftText: string
  /** The people picked after « @ » in that text: they stay mentions. */
  draftPicked: readonly ComposerSuggestion[]
  /** Read as soon as it is picked: its bubble has its size from the start. */
  info: Promise<MediaInfo>
}

/** A file confirmed, shown in the timeline until its message arrives. */
interface OutgoingFile {
  /** Names its upload, to stop it. */
  id: string
  item: StagedFile
  dimensions: MediaInfo['dimensions']
  isFailed: boolean
  send: {
    caption: string
    mentions: Mention[]
    replyToId: string | null
    /** Shared by the files confirmed together: they make one album (#567). */
    batch: string
  }
}

// The size of a picture in a message (MessageItem): the bubble keeps it
const PREVIEW_SIDE = 320

function release(staged: StagedFile): void {
  if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
}

/**
 * Sends files picked, dropped or pasted, in the room or in a thread. Nothing
 * leaves before the user confirms them in `dialog`, all at once; the caption
 * goes with the last file, so that images sent together stay one album (D89).
 * Each file shows at once in `outgoing`, from the file itself, with the
 * progress of its upload and a button to stop it, until it is sent; one that
 * failed stays there, to send again or drop (D322). `isSending` and
 * `progress` (0 to 100 of the file going up, null before the first byte) are
 * for the rest of the pane. A failure goes to `report` in words.
 */
export function useAttachmentSender(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void,
  /** The composer: its text goes into the caption, then it is emptied. */
  draft: { key: string; clear: () => void },
  /** The reply in progress: the file answers it, then the reply ends. */
  reply?: { id: string | null; clear: () => void },
  /** The dialog closed, sent or not: the focus goes back to the composer. */
  composerFocus?: RefObject<(() => void) | null>
): {
  send: (files: readonly File[]) => void
  isSending: boolean
  progress: number | null
  dialog: ReactElement | null
  outgoing: ReactElement | null
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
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
  const [outgoing, setOutgoing] = useState<readonly OutgoingFile[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  // The file going up now: the others wait their turn
  const [currentId, setCurrentId] = useState<string | null>(null)
  // Uploads go one at a time: they share the progress
  const lastUpload = useRef<Promise<void>>(Promise.resolve())
  // Stopped before their turn came
  const stopped = useRef(new Set<string>())
  // The previews still shown when the pane closes are released
  const shown = useRef(outgoing)
  shown.current = outgoing
  useEffect(
    () => () => {
      shown.current.forEach(entry => {
        release(entry.item)
      })
    },
    []
  )

  const sendOne = async (entry: OutgoingFile): Promise<void> => {
    const { file } = entry.item
    setProgress(null)
    setCurrentId(entry.id)
    const result = await app.attachments.sendAttachment(
      roomId,
      {
        name: file.name,
        mimeType: inferMimeType(file.name, file.type),
        data: new Uint8Array(await file.arrayBuffer()),
        caption: entry.send.caption,
        captionMentions: entry.send.mentions,
        batch: entry.send.batch,
        ...(await entry.item.info)
      },
      {
        input: 'pointer',
        threadId,
        replyToId: entry.send.replyToId,
        uploadId: entry.id,
        onProgress: ({ loaded, total }) => {
          setProgress(total > 0 ? Math.round((loaded / total) * 100) : null)
        }
      }
    )
    // Its message is in the timeline: the room's view is read again before
    // the bubble goes, so that nothing (an empty-chat card) shows between
    // them until the refresh of the whole account (LiveUpdates, D513)
    if (result.ok)
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
    // Sent, stopped, or refused whatever is tried again: the bubble goes
    if (
      result.ok ||
      result.error === 'cancelled' ||
      result.error === 'too_large' ||
      result.error === 'empty_file'
    ) {
      drop(entry)
    } else {
      setOutgoing(list =>
        list.map(other =>
          other.id === entry.id ? { ...other, isFailed: true } : other
        )
      )
    }
    if (result.ok || result.error === 'cancelled') return
    report(
      result.error === 'too_large'
        ? t('chat.tooLarge', { name: file.name })
        : result.error === 'room_not_ready'
          ? t('chat.notReady')
          : t('chat.sendFailed', { reason: describeError(t, result.error) })
    )
  }

  const drop = (entry: OutgoingFile): void => {
    release(entry.item)
    setOutgoing(list => list.filter(other => other.id !== entry.id))
  }

  /** Goes up after the files before it. */
  const upload = (entry: OutgoingFile): void => {
    lastUpload.current = lastUpload.current
      .then(() => {
        if (stopped.current.delete(entry.id)) return undefined
        return sendOne(entry)
      })
      .catch(() => {
        drop(entry)
      })
      .finally(() => {
        setCurrentId(null)
      })
  }

  // What had the focus when the dialog opened: it gets it back if the
  // composer does not take it (a touch screen)
  const opener = useRef<Element | null>(null)

  const send = (files: readonly File[]): void => {
    if (files.length === 0) return
    if (staged.length === 0) opener.current = document.activeElement
    report(null)
    // The first file of a batch takes the text typed before it
    const isFirstBatch = staged.length === 0
    const typed = isFirstBatch ? readDraft(draft.key).trim() : ''
    const typedPicked = isFirstBatch ? readDraftPicked(draft.key) : []
    const added = files.map((file, index) => ({
      file,
      previewUrl:
        file.type.startsWith('image/') ||
        computeAttachmentKind(inferMimeType(file.name, file.type)) === 'video'
          ? URL.createObjectURL(file)
          : null,
      draftText: index === 0 ? typed : '',
      draftPicked: index === 0 ? typedPicked : [],
      info: readMediaInfo(file)
    }))
    setStaged(current => [...current, ...added])
  }

  const [first] = staged

  const queue = (
    item: StagedFile,
    caption: string,
    mentions: Mention[],
    replyToId: string | null,
    batch: string
  ): void => {
    const entry: OutgoingFile = {
      id: crypto.randomUUID(),
      item,
      dimensions: null,
      isFailed: false,
      send: { caption, mentions, replyToId, batch }
    }
    setOutgoing(list => [...list, entry])
    void item.info.then(({ dimensions }) => {
      setOutgoing(list =>
        list.map(other =>
          other.id === entry.id ? { ...other, dimensions } : other
        )
      )
      return undefined
    })
    upload(entry)
  }

  /** The user stops a file going up, or waiting its turn. */
  const stop = (entry: OutgoingFile): void => {
    stopped.current.add(entry.id)
    void app.attachments.cancelAttachment(entry.id)
    drop(entry)
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
    })
  }

  const retry = (entry: OutgoingFile): void => {
    report(null)
    const again = { ...entry, isFailed: false }
    setOutgoing(list =>
      list.map(other => (other.id === entry.id ? again : other))
    )
    upload(again)
  }

  /** A failed file the user drops: nothing was sent. */
  const discard = (entry: OutgoingFile): void => {
    report(null)
    drop(entry)
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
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
    const batch = crypto.randomUUID()
    staged.forEach((item, index) => {
      const isLast = index === staged.length - 1
      queue(
        item,
        isLast ? caption : '',
        isLast ? pickedMentions(picked) : [],
        index === 0 ? replyToId : null,
        batch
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

  const isDialogOpen = first !== undefined
  useEffect(() => {
    if (!isDialogOpen) return
    const focus = composerFocus
    return () => {
      focus?.current?.()
      const { activeElement } = document
      const back = opener.current
      if (
        (!activeElement || activeElement === document.body) &&
        back instanceof HTMLElement &&
        back.isConnected
      )
        back.focus({ preventScroll: true })
    }
  }, [isDialogOpen, composerFocus])

  return {
    send,
    isSending: outgoing.some(entry => !entry.isFailed),
    progress,
    dialog: first ? (
      <AttachmentDialog
        // Files added while it is open join it; the caption stays
        title={
          staged.length > 1
            ? t('chat.sendFilesTitle', { smart_count: staged.length })
            : t('chat.sendFileTitle', { name: first.file.name })
        }
        previews={staged.map(({ file, previewUrl }) => {
          // An SVG shows in an <img>, where no script runs
          const kind = file.type.startsWith('image/')
            ? 'image'
            : computeAttachmentKind(inferMimeType(file.name, file.type))
          return {
            src: previewUrl ?? file.name,
            kind:
              previewUrl && (kind === 'image' || kind === 'video')
                ? kind
                : ('file' as const),
            name: file.name,
            sizeLabel: formatFileSize(file.size, lang)
          }
        })}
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
        initialPicked={first.draftPicked}
        triggers={triggers}
        mentionPattern={mentionPattern}
        onSend={confirm}
        onCancel={cancel}
      />
    ) : null,
    outgoing:
      outgoing.length > 0 ? (
        <>
          {outgoing.map(entry => {
            const { file, previewUrl } = entry.item
            const kind = computeAttachmentKind(
              inferMimeType(file.name, file.type)
            )
            return (
              <OutgoingAttachment
                key={entry.id}
                kind={kind === 'image' || kind === 'video' ? kind : 'file'}
                src={previewUrl}
                {...fitPreview(entry.dimensions ?? null, PREVIEW_SIDE)}
                name={file.name}
                sizeLabel={formatFileSize(file.size, lang)}
                progress={entry.id === currentId ? progress : null}
                isFailed={entry.isFailed}
                labels={{
                  sending: t('chat.sendingFile'),
                  cancel: t('common.cancel'),
                  failed: t('chat.notSent'),
                  retry: t('common.retry'),
                  discard: t('chat.discard')
                }}
                onCancel={() => {
                  stop(entry)
                }}
                onRetry={() => {
                  retry(entry)
                }}
                onDiscard={() => {
                  discard(entry)
                }}
              />
            )
          })}
        </>
      ) : null
  }
}
