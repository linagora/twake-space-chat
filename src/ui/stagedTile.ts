import { computeAttachmentKind, inferMimeType } from '@/domain/attachment'
import { type ComposerAttachment } from '@/ds/Composer/AttachmentStrip'

/**
 * The tile of a waiting file in the composer: a picture or a video with its
 * local preview, any other file as an icon. An SVG shows in an <img>, where
 * no script runs.
 *
 * Used by: useAttachmentSender.
 */
export function stagedTile(
  file: File,
  previewUrl: string | null,
  id: string
): ComposerAttachment {
  const base = { id, name: file.name }
  if (!previewUrl) return { ...base, kind: 'file', src: null }
  if (file.type.startsWith('image/'))
    return { ...base, kind: 'image', src: previewUrl }
  if (computeAttachmentKind(inferMimeType(file.name, file.type)) === 'video')
    return { ...base, kind: 'video', src: previewUrl }
  return { ...base, kind: 'file', src: previewUrl }
}
