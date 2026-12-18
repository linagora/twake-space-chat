import { imageExtension } from './attachment'

function isUnsafe(char: string): boolean {
  const code = char.charCodeAt(0)
  return char === '/' || char === '\\' || code < 0x20 || code === 0x7f
}

export function downloadName(name: string, mimeType: string): string {
  const safe = Array.from(name)
    .filter(char => !isUnsafe(char))
    .join('')
  const extension = imageExtension(mimeType)
  return extension === null || /\.[a-z0-9]+$/i.test(safe)
    ? safe
    : `${safe}.${extension}`
}
