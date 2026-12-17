import { computeAttachmentKind, inferMimeType } from '@/domain/attachment'
import { type ComposerAttachment } from '@/ds/Composer/AttachmentStrip'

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
