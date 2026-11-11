import { type ReactElement } from 'react'

import { computeAttachmentKind, inferMimeType } from '@/domain/attachment'
import { ImageViewer } from '@/ds/ImageViewer/ImageViewer'
import { setMiniVideo } from '@/ds/VideoPreview/MiniPlayer'

import { type StagedFile } from './outgoingFiles'
import { useI18n } from './useI18n'

/**
 * The viewer of a waiting file, opened from its tile in the composer; a
 * video can move to the corner player.
 *
 * Used by: useAttachmentSender (its `viewer`).
 */
export function StagedViewer({
  item,
  onClose
}: {
  item: StagedFile & { previewUrl: string }
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { file, previewUrl } = item
  const isVideo =
    computeAttachmentKind(inferMimeType(file.name, file.type)) === 'video'
  return (
    <ImageViewer
      src={previewUrl}
      alt={file.name}
      title={file.name}
      video={
        isVideo
          ? {
              unplayableLabel: null,
              poster: null,
              compactLabel: t('chat.videoPlayer.compact'),
              onError: () => undefined,
              // ponytail: the corner player keeps the local file; once the
              // file is sent its object URL is released and it stops
              onCompact: player => {
                setMiniVideo({
                  src: previewUrl,
                  label: file.name,
                  ratio: 16 / 9,
                  time: player.currentTime,
                  playing: !player.paused,
                  closeLabel: t('common.close')
                })
                onClose()
              }
            }
          : undefined
      }
      downloadLabel={t('chat.download', { name: file.name })}
      closeLabel={t('common.close')}
      loadingLabel={t('common.loading')}
      onDownload={() => {
        const link = document.createElement('a')
        link.href = previewUrl
        link.download = file.name
        link.click()
      }}
      onClose={onClose}
    />
  )
}
