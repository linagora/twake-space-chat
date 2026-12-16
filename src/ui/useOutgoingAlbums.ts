import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { type Mention } from '@/domain/mention'

import { useChatApp } from './chatAppContext'
import {
  changeAlbum,
  hasEntry,
  isReady,
  newAlbum,
  patchEntry,
  percent,
  releaseAlbums,
  sendOptions,
  uploadedOf,
  uploadOf,
  withoutEntry,
  type AlbumEntry,
  type OutgoingAlbumState
} from './outgoingAlbum'
import { isFinal, problemOf, release, type StagedFile } from './outgoingFiles'
import { chatKeys } from './queries'
import { useI18n, type Translate } from './useI18n'

type Edit = (album: OutgoingAlbumState) => OutgoingAlbumState
type ChatApp = ReturnType<typeof useChatApp>['app']
type UploadResult = Awaited<
  ReturnType<ChatApp['attachments']['uploadAttachment']>
>

/** The albums, as a ref as well as state, and the edits of them. */
interface Store {
  albums: readonly OutgoingAlbumState[]
  find: (albumId: string) => OutgoingAlbumState | undefined
  has: (albumId: string, entryId: string) => boolean
  add: (album: OutgoingAlbumState) => void
  change: (albumId: string, edit: Edit) => void
  patch: (albumId: string, entryId: string, edit: Partial<AlbumEntry>) => void
  drop: (albumId: string) => void
}

/** What the steps of an album's life share; the last three are late-bound. */
interface Flow {
  store: Store
  app: ChatApp
  roomId: string
  threadId: string | null
  accountKey: string
  queryClient: QueryClient
  t: Translate
  lang: string
  report: (problem: string | null) => void
  settle: (albumId: string) => Promise<void>
  uploadAll: (album: OutgoingAlbumState, entries: readonly AlbumEntry[]) => void
  remove: (albumId: string, entry: AlbumEntry) => void
}

/**
 * Holds the albums in a ref as well as in state, so that the result of an
 * upload, arriving later, reads the albums as they are now. When the pane
 * closes the previews are released and the albums are let go, so that a file
 * still being read never starts its upload afterwards.
 *
 * Used by: useOutgoingAlbums.
 */
function useAlbumStore(): Store {
  const [albums, setAlbums] = useState<readonly OutgoingAlbumState[]>([])
  const current = useRef(albums)
  useEffect(
    () => () => {
      releaseAlbums(current.current)
      current.current = []
    },
    []
  )
  const save = (next: readonly OutgoingAlbumState[]): void => {
    current.current = next
    setAlbums(next)
  }
  return {
    albums,
    find: id => current.current.find(each => each.id === id),
    has: (albumId, entryId) => hasEntry(current.current, albumId, entryId),
    add: album => {
      save([...current.current, album])
    },
    change: (albumId, edit) => {
      save(changeAlbum(current.current, albumId, edit))
    },
    patch: (albumId, entryId, edit) => {
      save(patchEntry(current.current, albumId, entryId, edit))
    },
    drop: albumId => {
      save(current.current.filter(each => each.id !== albumId))
    }
  }
}

/** Sends the messages once every file is up; an empty album just goes. */
async function settle(flow: Flow, albumId: string): Promise<void> {
  const album = flow.store.find(albumId)
  if (!album) return
  if (album.entries.length === 0) flow.store.drop(albumId)
  else if (isReady(album)) await sendAlbum(flow, album)
}

/** Sends the gallery with its caption; the view is read again before the bubble goes. */
async function sendAlbum(flow: Flow, album: OutgoingAlbumState): Promise<void> {
  const { store, roomId } = flow
  store.change(album.id, each => ({ ...each, isSending: true }))
  const result = await flow.app.attachments.sendUploadedAttachments(
    roomId,
    uploadedOf(album),
    sendOptions(album, flow.threadId)
  )
  if (!result.ok) {
    store.change(album.id, each => ({ ...each, isSending: false }))
    failSend(flow, album, result.error)
    return
  }
  // The gallery is in the timeline: the view of the room is read again
  // before the bubble goes, so that nothing shows between them (D513)
  await flow.queryClient.invalidateQueries({
    queryKey: chatKeys.chatView(flow.accountKey, roomId)
  })
  album.entries.forEach(entry => {
    release(entry.item)
  })
  store.drop(album.id)
}

/** The messages did not go: the files are up, only sending is tried again. */
function failSend(flow: Flow, album: OutgoingAlbumState, error: string): void {
  if (error === 'room_encryption_changed') {
    // What was uploaded was encrypted for the old state of the room
    album.entries.forEach(entry => {
      flow.store.patch(album.id, entry.id, {
        status: 'uploading',
        uploaded: null
      })
    })
    flow.uploadAll(album, album.entries)
    return
  }
  const last = album.entries.at(-1)
  if (last) flow.store.patch(album.id, last.id, { status: 'failed' })
  flow.report(problemOf(flow.t, error, last?.item.file.name ?? '', flow.lang))
}

/**
 * Starts the upload of a file; returns once it has started, not when it
 * ends, so that the files of an album start in the order picked.
 */
async function startUpload(
  flow: Flow,
  album: OutgoingAlbumState,
  entry: AlbumEntry
): Promise<void> {
  const { store } = flow
  const data = new Uint8Array(await entry.item.file.arrayBuffer())
  const info = await entry.item.info
  if (!store.has(album.id, entry.id)) return
  const pending = flow.app.attachments.uploadAttachment(
    flow.roomId,
    uploadOf(album, entry, data, info),
    {
      input: 'pointer',
      uploadId: entry.id,
      onProgress: progress => {
        store.patch(album.id, entry.id, { progress: percent(progress) })
      }
    }
  )
  void finishUpload(flow, album.id, entry, pending)
}

/** Waits for the end of an upload, then shows its result and tries to send. */
async function finishUpload(
  flow: Flow,
  albumId: string,
  entry: AlbumEntry,
  pending: Promise<UploadResult>
): Promise<void> {
  const result = await pending
  // Stopped or dropped meanwhile: nothing to show
  if (!flow.store.has(albumId, entry.id)) return
  onUploadEnded(flow, albumId, entry, result)
  await flow.settle(albumId)
}

/** A file is up, or it is refused (it leaves) or it failed (it waits, D322). */
function onUploadEnded(
  flow: Flow,
  albumId: string,
  entry: AlbumEntry,
  result: UploadResult
): void {
  if (result.ok) {
    flow.store.patch(albumId, entry.id, {
      status: 'uploaded',
      uploaded: result.uploaded
    })
    return
  }
  if (isFinal(result)) removeEntry(flow, albumId, entry, false)
  else flow.store.patch(albumId, entry.id, { status: 'failed' })
  flow.report(
    problemOf(
      flow.t,
      result.error,
      entry.item.file.name,
      flow.lang,
      'maxSize' in result ? result.maxSize : null
    )
  )
}

/** Starts the uploads of the files one after the other, in order. */
function uploadAll(
  flow: Flow,
  album: OutgoingAlbumState,
  entries: readonly AlbumEntry[]
): void {
  void entries.reduce(
    (started, entry) => started.then(() => startUpload(flow, album, entry)),
    Promise.resolve()
  )
}

/** The file leaves the album; the others go without it (or the album ends). */
function removeEntry(
  flow: Flow,
  albumId: string,
  entry: AlbumEntry,
  doSettle = true
): void {
  release(entry.item)
  flow.store.change(albumId, album => withoutEntry(album, entry.id))
  if (doSettle) void flow.settle(albumId)
}

/** Try again: send again if the file is up already, else upload it again. */
function retryEntry(flow: Flow, albumId: string, entry: AlbumEntry): void {
  flow.report(null)
  const album = flow.store.find(albumId)
  if (!album) return
  // Up already, only the sending failed: send again, never upload again
  if (entry.uploaded) {
    flow.store.patch(albumId, entry.id, { status: 'uploaded' })
    void flow.settle(albumId)
    return
  }
  flow.store.patch(albumId, entry.id, { status: 'uploading', progress: null })
  void startUpload(flow, album, entry)
}

/**
 * The images and videos confirmed together, going up as one album (D89):
 * `albums` is what the timeline shows until the gallery arrives. All the
 * files go up at once, each with its own progress and without the caption;
 * the messages are sent only when every one is up, the caption and the
 * mentions with them, so that the recipient gets one ready gallery. A failed
 * file waits for the user (D322): try again, or drop it and the others go
 * without it.
 *
 * How it works: the albums live in a store (ref and state); the steps of the
 * life of an album are plain functions that share a `Flow` (the store, the
 * app, the room).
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
  const store = useAlbumStore()
  const flow: Flow = {
    store,
    app,
    roomId,
    threadId,
    accountKey,
    queryClient,
    t,
    lang,
    report,
    settle: albumId => settle(flow, albumId),
    uploadAll: (album, entries) => {
      uploadAll(flow, album, entries)
    },
    remove: (albumId, entry) => {
      removeEntry(flow, albumId, entry)
    }
  }
  const trackDiscard = (): void => {
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
    })
  }

  return {
    albums: store.albums,
    add: (staged, caption, mentions, replyToId) => {
      const album = newAlbum(staged, caption, mentions, replyToId)
      store.add(album)
      uploadAll(flow, album, album.entries)
    },
    stop: (albumId, entry) => {
      void app.attachments.cancelAttachment(entry.id)
      flow.remove(albumId, entry)
      trackDiscard()
    },
    retry: (albumId, entry) => {
      retryEntry(flow, albumId, entry)
    },
    discard: (albumId, entry) => {
      report(null)
      flow.remove(albumId, entry)
      trackDiscard()
    }
  }
}
