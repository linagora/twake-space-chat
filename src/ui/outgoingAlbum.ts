import { type UploadedFile } from '@/application/useCases/attachments'
import {
  computeAttachmentKind,
  inferMimeType,
  type AttachmentUpload
} from '@/domain/attachment'
import { type Mention } from '@/domain/mention'
import { randomId } from '@/domain/randomId'

import { release, type StagedFile } from './outgoingFiles'

export interface AlbumEntry {
  id: string
  item: StagedFile
  status: 'uploading' | 'uploaded' | 'failed'
  progress: number | null
  uploaded: UploadedFile | null
}

export interface OutgoingAlbumState {
  id: string
  batch: string
  replyToId: string | null
  caption: string
  mentions: Mention[]
  entries: readonly AlbumEntry[]
  isSending: boolean
}

function isAlbumMedia(file: File): boolean {
  const kind = computeAttachmentKind(inferMimeType(file.name, file.type))
  return kind === 'image' || kind === 'video'
}

export function isReady(album: OutgoingAlbumState): boolean {
  return (
    !album.isSending &&
    album.entries.length > 0 &&
    album.entries.every(entry => entry.status === 'uploaded')
  )
}

export function splitGallery(staged: readonly StagedFile[]): {
  media: readonly StagedFile[]
  others: readonly StagedFile[]
} {
  const media = staged.filter(item => isAlbumMedia(item.file))
  return media.length >= 2
    ? { media, others: staged.filter(item => !media.includes(item)) }
    : { media: [], others: staged }
}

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

export function releaseAlbums(albums: readonly OutgoingAlbumState[]): void {
  albums.forEach(album => {
    album.entries.forEach(entry => {
      release(entry.item)
    })
  })
}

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

export function changeAlbum(
  albums: readonly OutgoingAlbumState[],
  albumId: string,
  edit: (album: OutgoingAlbumState) => OutgoingAlbumState
): readonly OutgoingAlbumState[] {
  return albums.map(album => (album.id === albumId ? edit(album) : album))
}

export function withoutEntry(
  album: OutgoingAlbumState,
  entryId: string
): OutgoingAlbumState {
  return {
    ...album,
    entries: album.entries.filter(each => each.id !== entryId)
  }
}

export function uploadedOf(album: OutgoingAlbumState): UploadedFile[] {
  return album.entries.flatMap(entry => entry.uploaded ?? [])
}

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

export function percent({
  loaded,
  total
}: {
  loaded: number
  total: number
}): number | null {
  return total > 0 ? Math.round((loaded / total) * 100) : null
}
