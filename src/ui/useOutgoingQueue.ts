import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { inferMimeType } from '@/domain/attachment'
import { type Mention } from '@/domain/mention'
import { randomId } from '@/domain/randomId'

import { useChatApp } from './chatAppContext'
import {
  isFinal,
  problemOf,
  release,
  type OutgoingFile,
  type StagedFile
} from './outgoingFiles'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * The files confirmed and going up, one at a time: `outgoing` is what the
 * timeline shows until each message arrives, `progress` (0 to 100, null
 * before the first byte) is that of `currentId`. A failure goes to `report`.
 * It keeps the queue in a ref (a promise chain) and the entries in state.
 *
 * Used by: useAttachmentSender.
 */
export function useOutgoingQueue(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void
): {
  outgoing: readonly OutgoingFile[]
  progress: number | null
  currentId: string | null
  queue: (
    item: StagedFile,
    caption: string,
    mentions: Mention[],
    replyToId: string | null,
    batch: string
  ) => void
  stop: (entry: OutgoingFile) => void
  retry: (entry: OutgoingFile) => void
  discard: (entry: OutgoingFile) => void
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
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

  const patch = (id: string, change: Partial<OutgoingFile>): void => {
    setOutgoing(list =>
      list.map(other => (other.id === id ? { ...other, ...change } : other))
    )
  }

  const drop = (entry: OutgoingFile): void => {
    release(entry.item)
    setOutgoing(list => list.filter(other => other.id !== entry.id))
  }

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
    if (isFinal(result)) drop(entry)
    else patch(entry.id, { isFailed: true })
    if (result.ok || result.error === 'cancelled') return
    report(
      problemOf(
        t,
        result.error,
        file.name,
        lang,
        'maxSize' in result ? result.maxSize : null
      )
    )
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

  const queue = (
    item: StagedFile,
    caption: string,
    mentions: Mention[],
    replyToId: string | null,
    batch: string
  ): void => {
    const entry: OutgoingFile = {
      id: randomId(),
      item,
      dimensions: null,
      isFailed: false,
      send: { caption, mentions, replyToId, batch }
    }
    setOutgoing(list => [...list, entry])
    void item.info.then(({ dimensions }) => {
      patch(entry.id, { dimensions })
      return undefined
    })
    upload(entry)
  }

  const trackDiscard = (): void => {
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
    })
  }

  /** The user stops a file going up, or waiting its turn. */
  const stop = (entry: OutgoingFile): void => {
    stopped.current.add(entry.id)
    void app.attachments.cancelAttachment(entry.id)
    drop(entry)
    trackDiscard()
  }

  const retry = (entry: OutgoingFile): void => {
    report(null)
    const again = { ...entry, isFailed: false }
    patch(entry.id, { isFailed: false })
    upload(again)
  }

  /** A failed file the user drops: nothing was sent. */
  const discard = (entry: OutgoingFile): void => {
    report(null)
    drop(entry)
    trackDiscard()
  }

  return { outgoing, progress, currentId, queue, stop, retry, discard }
}
