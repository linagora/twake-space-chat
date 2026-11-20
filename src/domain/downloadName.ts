import { imageExtension } from './attachment'

/** A path separator or a control character: what no file name may hold. */
function isUnsafe(char: string): boolean {
  const code = char.charCodeAt(0)
  return char === '/' || char === '\\' || code < 0x20 || code === 0x7f
}

/**
 * The name a file of a message is saved under (Dxxx): the name its sender
 * gave, without path separators nor control characters, and with the
 * extension of its type when it is an image sent without one (`image` of
 * `image/png` is saved as `image.png`). A name that ends with an extension
 * keeps it, whatever the type says.
 * Used by: downloadAttachment.
 */
export function downloadName(name: string, mimeType: string): string {
  const safe = Array.from(name)
    .filter(char => !isUnsafe(char))
    .join('')
  const extension = imageExtension(mimeType)
  // ponytail: « Photo 10.32 » counts as having an extension and keeps its name
  return extension === null || /\.[a-z0-9]+$/i.test(safe)
    ? safe
    : `${safe}.${extension}`
}
