import { type UploadedFile } from '@/application/useCases/attachments'
import {
  computeAttachmentKind,
  inferMimeType,
  type AttachmentUpload
} from '@/domain/attachment'
import { type Mention } from '@/domain/mention'
import { randomId } from '@/domain/randomId'

import { release, type StagedFile } from './outgoingFiles'

/** One file of an album going up. */
export interface AlbumEntry {
  /** Names its upload, to stop it. */
  id: string
  item: StagedFile
  /** `failed` waits for the user: try again or drop it (D322). */
  status: 'uploading' | 'uploaded' | 'failed'
  /** 0 to 100, null before the first byte. */
  progress: number | null
  /** What the server holds once it is up: the message is sent from it. */
  uploaded: UploadedFile | null
}

/** Images and videos confirmed together, shown as one bubble until sent. */
export interface OutgoingAlbumState {
  id: string
  /** Shared by its files: they make one album (#567). */
  batch: string
  replyToId: string | null
  /** The text of the gallery: it goes with the send, never with an upload. */
  caption: string
  mentions: Mention[]
  entries: readonly AlbumEntry[]
  /** Every file is up and the messages are going out. */
  isSending: boolean
}

/** A picture or a video: what an album can hold. */
function isAlbumMedia(file: File): boolean {
  const kind = computeAttachmentKind(inferMimeType(file.name, file.type))
  return kind === 'image' || kind === 'video'
}

/** Nothing left to wait for: every file is up, and there is one. */
export function isReady(album: OutgoingAlbumState): boolean {
  return (
    !album.isSending &&
    album.entries.length > 0 &&
    album.entries.every(entry => entry.status === 'uploaded')
  )
}

/**
 * Two pictures or videos or more go up as one album; every other file is a
 * message of its own. With fewer than two, nothing makes an album.
 */
export function splitGallery(staged: readonly StagedFile[]): {
  media: readonly StagedFile[]
  others: readonly StagedFile[]
} {
  const media = staged.filter(item => isAlbumMedia(item.file))
  return media.length >= 2
    ? { media, others: staged.filter(item => !media.includes(item)) }
    : { media: [], others: staged }
}

/** The files just confirmed, as an album; the caption goes with the send (D89). */
export function newAlbum(
  staged: readonly StagedFile[],
  caption: string,
  mentions: Mention[],
  replyToId: string | null
): OutgoingAlbumState {
  return {
    id: randomId(),
    batch: randomId(),
    replyToId,
    caption,
    mentions,
    isSending: false,
    entries: staged.map(item => ({
      id: randomId(),
      item,
      status: 'uploading',
      progress: null,
      uploaded: null
    }))
  }
}

/** Frees the previews of the files of these albums. */
export function releaseAlbums(albums: readonly OutgoingAlbumState[]): void {
  albums.forEach(album => {
    album.entries.forEach(entry => {
      release(entry.item)
    })
  })
}

/** The album with that change on the one entry of it. */
export function patchEntry(
  albums: readonly OutgoingAlbumState[],
  albumId: string,
  entryId: string,
  edit: Partial<AlbumEntry>
): readonly OutgoingAlbumState[] {
  return albums.map(album =>
    album.id === albumId
      ? {
          ...album,
          entries: album.entries.map(entry =>
            entry.id === entryId ? { ...entry, ...edit } : entry
          )
        }
      : album
  )
}

/** The album with that change, the others untouched. */
export function changeAlbum(
  albums: readonly OutgoingAlbumState[],
  albumId: string,
  edit: (album: OutgoingAlbumState) => OutgoingAlbumState
): readonly OutgoingAlbumState[] {
  return albums.map(album => (album.id === albumId ? edit(album) : album))
}

/** The album without that file. */
export function withoutEntry(
  album: OutgoingAlbumState,
  entryId: string
): OutgoingAlbumState {
  return {
    ...album,
    entries: album.entries.filter(each => each.id !== entryId)
  }
}

/** What the server holds of the files, in the order picked. */
export function uploadedOf(album: OutgoingAlbumState): UploadedFile[] {
  return album.entries.flatMap(entry => entry.uploaded ?? [])
}

/** What goes with the send of the gallery. */
export function sendOptions(
  album: OutgoingAlbumState,
  threadId: string | null
): {
  threadId: string | null
  replyToId: string | null
  caption: string
  mentions: Mention[]
} {
  return {
    threadId,
    replyToId: album.replyToId,
    caption: album.caption,
    mentions: album.mentions
  }
}

export function hasEntry(
  albums: readonly OutgoingAlbumState[],
  albumId: string,
  entryId: string
): boolean {
  return albums.some(
    album =>
      album.id === albumId && album.entries.some(each => each.id === entryId)
  )
}

/** The file as the server is given it, with what was read of it. */
export function uploadOf(
  album: OutgoingAlbumState,
  entry: AlbumEntry,
  data: Uint8Array,
  info: Pick<AttachmentUpload, 'dimensions' | 'duration' | 'thumbnail'>
): AttachmentUpload {
  const { file } = entry.item
  return {
    name: file.name,
    mimeType: inferMimeType(file.name, file.type),
    data,
    batch: album.batch,
    ...info
  }
}

/** 0 to 100, null while the size is not known. */
export function percent({
  loaded,
  total
}: {
  loaded: number
  total: number
}): number | null {
  return total > 0 ? Math.round((loaded / total) * 100) : null
}
