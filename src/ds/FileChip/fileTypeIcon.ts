import { File, FileTypeFiles, getFileTypeIcon } from '@linagora/twake-icons'

export function fileTypeIcon(
  name: string,
  mimeType: string
): typeof FileTypeFiles {
  const isGeneric = mimeType === '' || mimeType === 'application/octet-stream'
  const icon = getFileTypeIcon(name, isGeneric ? undefined : mimeType)
  return icon === File ? FileTypeFiles : icon
}
