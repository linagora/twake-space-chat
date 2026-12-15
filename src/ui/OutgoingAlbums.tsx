import { type ReactElement } from 'react'

import {
  OutgoingAlbum,
  type OutgoingAlbumTile
} from '@/ds/OutgoingAlbum/OutgoingAlbum'

import { useDisplayPreferences } from './displayPreferences'
import { type AlbumEntry, type OutgoingAlbumState } from './outgoingAlbum'
import { useI18n } from './useI18n'

function tileOf(entry: AlbumEntry): OutgoingAlbumTile {
  const { file, previewUrl } = entry.item
  return {
    id: entry.id,
    kind: file.type.startsWith('video/') ? 'video' : 'image',
    src: previewUrl,
    name: file.name,
    progress: entry.progress,
    isUploaded: entry.status === 'uploaded',
    isFailed: entry.status === 'failed'
  }
}

/**
 * The albums going up, as one bubble each in the timeline: the local previews
 * with a ring per file, the caption under the grid, until the gallery arrives.
 *
 * Used by: useAttachmentSender (its `outgoing`).
 */
export function OutgoingAlbums({
  albums,
  onCancel,
  onRetry,
  onDiscard
}: {
  albums: readonly OutgoingAlbumState[]
  onCancel: (albumId: string, entry: AlbumEntry) => void
  onRetry: (albumId: string, entry: AlbumEntry) => void
  onDiscard: (albumId: string, entry: AlbumEntry) => void
}): ReactElement {
  const { t } = useI18n()
  const display = useDisplayPreferences()
  return (
    <>
      {albums.map(album => {
        const act =
          (action: typeof onCancel) =>
          (id: string): void => {
            const entry = album.entries.find(each => each.id === id)
            if (entry) action(album.id, entry)
          }
        return (
          <OutgoingAlbum
            key={album.id}
            tiles={album.entries.map(tileOf)}
            caption={album.entries.at(-1)?.caption ?? ''}
            isStart={display.bubbleAlign === 'left'}
            labels={{
              sending: t('chat.sendingFile'),
              cancel: t('common.cancel'),
              failed: t('chat.notSent'),
              retry: t('common.retry'),
              discard: t('chat.discard')
            }}
            onCancel={act(onCancel)}
            onRetry={act(onRetry)}
            onDiscard={act(onDiscard)}
          />
        )
      })}
    </>
  )
}
