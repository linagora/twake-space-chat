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

interface Store {
  albums: readonly OutgoingAlbumState[]
  find: (albumId: string) => OutgoingAlbumState | undefined
  has: (albumId: string, entryId: string) => boolean
  add: (album: OutgoingAlbumState) => void
  change: (albumId: string, edit: Edit) => void
  patch: (albumId: string, entryId: string, edit: Partial<AlbumEntry>) => void
  drop: (albumId: string) => void
}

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

async function settle(flow: Flow, albumId: string): Promise<void> {
  const album = flow.store.find(albumId)
  if (!album) return
  if (album.entries.length === 0) flow.store.drop(albumId)
  else if (isReady(album)) await sendAlbum(flow, album)
}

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
  await flow.queryClient.invalidateQueries({
    queryKey: chatKeys.chatView(flow.accountKey, roomId)
  })
  album.entries.forEach(entry => {
    release(entry.item)
  })
  store.drop(album.id)
}

function failSend(flow: Flow, album: OutgoingAlbumState, error: string): void {
  if (error === 'room_encryption_changed') {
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

async function finishUpload(
  flow: Flow,
  albumId: string,
  entry: AlbumEntry,
  pending: Promise<UploadResult>
): Promise<void> {
  const result = await pending
  if (!flow.store.has(albumId, entry.id)) return
  onUploadEnded(flow, albumId, entry, result)
  await flow.settle(albumId)
}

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

function retryEntry(flow: Flow, albumId: string, entry: AlbumEntry): void {
  flow.report(null)
  const album = flow.store.find(albumId)
  if (!album) return
  if (entry.uploaded) {
    flow.store.patch(albumId, entry.id, { status: 'uploaded' })
    void flow.settle(albumId)
    return
  }
  flow.store.patch(albumId, entry.id, { status: 'uploading', progress: null })
  void startUpload(flow, album, entry)
}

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
