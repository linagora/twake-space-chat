import { type ReactElement } from 'react'

import { computeAttachmentKind, inferMimeType } from '@/domain/attachment'
import { fitPreview } from '@/domain/format'
import { OutgoingAttachment } from '@/ds/OutgoingAttachment/OutgoingAttachment'

import { useDisplayPreferences } from './displayPreferences'
import { formatFileSize } from './format'
import { type OutgoingFile } from './outgoingFiles'
import { useI18n } from './useI18n'

// The size of a picture in a message (MessageItem): the bubble keeps it
const PREVIEW_SIDE = 320

/**
 * The files going up, as bubbles in the timeline, each with its progress, a
 * button to stop it, and, once failed, to send it again or drop it.
 *
 * Used by: useAttachmentSender (its `outgoing`).
 */
export function OutgoingList({
  entries,
  currentId,
  progress,
  onCancel,
  onRetry,
  onDiscard
}: {
  entries: readonly OutgoingFile[]
  currentId: string | null
  progress: number | null
  onCancel: (entry: OutgoingFile) => void
  onRetry: (entry: OutgoingFile) => void
  onDiscard: (entry: OutgoingFile) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  return (
    <>
      {entries.map(entry => {
        const { file, previewUrl } = entry.item
        const kind = computeAttachmentKind(inferMimeType(file.name, file.type))
        return (
          <OutgoingAttachment
            key={entry.id}
            kind={kind === 'image' || kind === 'video' ? kind : 'file'}
            src={previewUrl}
            {...fitPreview(entry.dimensions ?? null, PREVIEW_SIDE)}
            isStart={display.bubbleAlign === 'left'}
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
              onCancel(entry)
            }}
            onRetry={() => {
              onRetry(entry)
            }}
            onDiscard={() => {
              onDiscard(entry)
            }}
          />
        )
      })}
    </>
  )
}
