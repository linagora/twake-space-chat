import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { type Mention } from '@/domain/mention'

import { useChatApp } from './chatAppContext'
import {
  hasEntry,
  isReady,
  newAlbum,
  patchEntry,
  percent,
  releaseAlbums,
  uploadOf,
  type AlbumEntry,
  type OutgoingAlbumState
} from './outgoingAlbum'
import { isFinal, problemOf, release, type StagedFile } from './outgoingFiles'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * The images and videos confirmed together, going up as one album (D89):
 * `albums` is what the timeline shows until the gallery arrives. All the
 * files go up at once, each with its own progress; the messages are sent
 * only when every one is up, so that the recipient gets one ready gallery.
 * A failed file waits for the user (D322): try again, or drop it and the
 * others go without it.
 *
 * How it works: the albums live in a ref as well as in state, so that the
 * result of an upload, arriving later, reads the albums as they are now.
 *
 * Used by: useAttachmentSender.
 */
export function useOutgoingAlbums(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void
): {
  albums: readonly OutgoingAlbumState[]
  add: (
    staged: readonly StagedFile[],
    caption: string,
    mentions: Mention[],
    replyToId: string | null
  ) => void
  stop: (albumId: string, entry: AlbumEntry) => void
  retry: (albumId: string, entry: AlbumEntry) => void
  discard: (albumId: string, entry: AlbumEntry) => void
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [albums, setAlbums] = useState<readonly OutgoingAlbumState[]>([])
  const current = useRef(albums)
  // The pane closes: the previews are released and the albums are let go, so
  // that a file still being read never starts its upload afterwards
  useEffect(
    () => () => {
      releaseAlbums(current.current)
      current.current = []
    },
    []
  )

  const commit = (next: readonly OutgoingAlbumState[]): void => {
    current.current = next
    setAlbums(next)
  }
  const change = (
    albumId: string,
    edit: (album: OutgoingAlbumState) => OutgoingAlbumState
  ): void => {
    commit(
      current.current.map(album => (album.id === albumId ? edit(album) : album))
    )
  }
  const patch = (
    albumId: string,
    entryId: string,
    edit: Partial<AlbumEntry>
  ): void => {
    commit(patchEntry(current.current, albumId, entryId, edit))
  }
  const has = (albumId: string, entryId: string): boolean =>
    hasEntry(current.current, albumId, entryId)

  /** Sends the messages once every file is up; an empty album just goes. */
  const settle = async (albumId: string): Promise<void> => {
    const album = current.current.find(each => each.id === albumId)
    if (!album) return
    if (album.entries.length === 0) {
      commit(current.current.filter(each => each.id !== albumId))
      return
    }
    if (!isReady(album)) return
    change(albumId, each => ({ ...each, isSending: true }))
    const result = await app.attachments.sendUploadedAttachments(
      roomId,
      album.entries.flatMap(entry => entry.uploaded ?? []),
      { threadId, replyToId: album.replyToId }
    )
    if (!result.ok) {
      change(albumId, each => ({ ...each, isSending: false }))
      failSend(album, result.error)
      return
    }
    // The gallery is in the timeline: the view of the room is read again
    // before the bubble goes, so that nothing shows between them (D513)
    await queryClient.invalidateQueries({
      queryKey: chatKeys.chatView(accountKey, roomId)
    })
    album.entries.forEach(entry => {
      release(entry.item)
    })
    commit(current.current.filter(each => each.id !== albumId))
  }

  /** The messages did not go: the files are up, only sending is tried again. */
  const failSend = (album: OutgoingAlbumState, error: string): void => {
    if (error === 'room_encryption_changed') {
      // What was uploaded was encrypted for the old state of the room
      album.entries.forEach(entry => {
        patch(album.id, entry.id, { status: 'uploading', uploaded: null })
      })
      uploadAll(album, album.entries)
      return
    }
    const last = album.entries.at(-1)
    if (last) patch(album.id, last.id, { status: 'failed' })
    report(problemOf(t, error, last?.item.file.name ?? '', lang))
  }

  /**
   * Starts the upload of a file; returns once it has started, not when it
   * ends, so that the files of an album start in the order picked.
   */
  const upload = async (
    album: OutgoingAlbumState,
    entry: AlbumEntry
  ): Promise<void> => {
    const { file } = entry.item
    const data = new Uint8Array(await file.arrayBuffer())
    const info = await entry.item.info
    if (!has(album.id, entry.id)) return
    const pending = app.attachments.uploadAttachment(
      roomId,
      uploadOf(album, entry, data, info),
      {
        input: 'pointer',
        uploadId: entry.id,
        onProgress: progress => {
          patch(album.id, entry.id, {
            progress: percent(progress)
          })
        }
      }
    )
    void pending.then(result => {
      // Stopped or dropped meanwhile: nothing to show
      if (!has(album.id, entry.id)) return
      if (result.ok) {
        patch(album.id, entry.id, {
          status: 'uploaded',
          uploaded: result.uploaded
        })
      } else {
        if (isFinal(result)) remove(album.id, entry)
        else patch(album.id, entry.id, { status: 'failed' })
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
      void settle(album.id)
    })
  }

  /** Starts the uploads of the files one after the other, in order. */
  const uploadAll = (
    album: OutgoingAlbumState,
    entries: readonly AlbumEntry[]
  ): void => {
    void entries.reduce(
      (started, entry) => started.then(() => upload(album, entry)),
      Promise.resolve()
    )
  }

  const remove = (albumId: string, entry: AlbumEntry): void => {
    release(entry.item)
    change(albumId, album => ({
      ...album,
      entries: album.entries.filter(each => each.id !== entry.id)
    }))
    void settle(albumId)
  }

  const trackDiscard = (): void => {
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
    })
  }

  return {
    albums,
    add: (staged, caption, mentions, replyToId) => {
      const album = newAlbum(staged, caption, mentions, replyToId)
      commit([...current.current, album])
      uploadAll(album, album.entries)
    },
    stop: (albumId, entry) => {
      void app.attachments.cancelAttachment(entry.id)
      remove(albumId, entry)
      trackDiscard()
    },
    retry: (albumId, entry) => {
      report(null)
      const album = current.current.find(each => each.id === albumId)
      if (!album) return
      // Up already, only the sending failed: send again, never upload again
      if (entry.uploaded) {
        patch(albumId, entry.id, { status: 'uploaded' })
        void settle(albumId)
        return
      }
      patch(albumId, entry.id, { status: 'uploading', progress: null })
      void upload(album, entry)
    },
    discard: (albumId, entry) => {
      report(null)
      remove(albumId, entry)
      trackDiscard()
    }
  }
}
