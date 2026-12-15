import { ignoreExpected } from '@/domain/expected'
const MAX_WIDTH = 1920
const QUALITY = 0.85

/** A PNG screenshot of a call is too heavy to upload: re-encode it as a smaller JPEG. */
export async function encodeJpeg(png: Uint8Array): Promise<Uint8Array | null> {
  if (
    typeof createImageBitmap !== 'function' ||
    typeof OffscreenCanvas !== 'function'
  ) {
    return null
  }
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(
      new Blob([png as BlobPart], { type: 'image/png' })
    )
    const scale = Math.min(1, MAX_WIDTH / bitmap.width)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(bitmap, 0, 0, width, height)
    const blob = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: QUALITY
    })
    const jpeg = new Uint8Array(await blob.arrayBuffer())
    return jpeg.byteLength < png.byteLength ? jpeg : null
  } catch (error) {
    ignoreExpected(error, 'no JPEG leaves the PNG as it is')
    return null
  } finally {
    bitmap?.close()
  }
}
