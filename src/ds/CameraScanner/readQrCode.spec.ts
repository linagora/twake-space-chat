import { qrModules } from '@/ds/QrCode/qrModules'

import { readQrCode } from './readQrCode'

/** The code as a camera would see it: dark modules on white, with a margin. */
function paint(
  path: string,
  size: number
): Uint8ClampedArray & { extent: number } {
  const scale = 6
  const quiet = 4
  const extent = (size + 2 * quiet) * scale
  const pixels = new Uint8ClampedArray(extent * extent * 4).fill(255)
  for (const square of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const column = Number(square[1]) + quiet
    const row = Number(square[2]) + quiet
    for (let y = row * scale; y < (row + 1) * scale; y += 1) {
      for (let x = column * scale; x < (column + 1) * scale; x += 1) {
        const at = (y * extent + x) * 4
        pixels[at] = 0
        pixels[at + 1] = 0
        pixels[at + 2] = 0
      }
    }
  }
  return Object.assign(pixels, { extent })
}

describe('readQrCode', () => {
  it('gives back the bytes the code was made of, whatever they are', async () => {
    // What a verification code looks like: a prefix, then raw key bytes
    const bytes = Uint8Array.from([
      ...new TextEncoder().encode('MATRIX'),
      2,
      0,
      0,
      255,
      128,
      10,
      13,
      ...Array.from({ length: 64 }, (_, i) => (i * 37 + 11) % 256)
    ])
    const modules = await qrModules(bytes)
    const frame = paint(modules.path, modules.size)

    const read = await readQrCode(frame, frame.extent, frame.extent)

    expect(read).toEqual(bytes)
  })

  it('finds no code in a blank frame', async () => {
    const blank = new Uint8ClampedArray(64 * 64 * 4).fill(255)

    expect(await readQrCode(blank, 64, 64)).toBeNull()
  })
})
