import { File, FileTypeFiles, getFileTypeIcon } from '@linagora/twake-icons'

/**
 * The Twake UI icon of a file type, from its mime type, else from the
 * extension of its name. `getFileTypeIcon` falls back to the plain `File`
 * sheet; an unknown type shows `FileTypeFiles` instead. A sender's mime of
 * `application/octet-stream` or none says nothing: the extension decides.
 *
 * Used by: MessageItem (the chip of a file).
 */
export function fileTypeIcon(
  name: string,
  mimeType: string
): typeof FileTypeFiles {
  const isGeneric = mimeType === '' || mimeType === 'application/octet-stream'
  const icon = getFileTypeIcon(name, isGeneric ? undefined : mimeType)
  return icon === File ? FileTypeFiles : icon
}
