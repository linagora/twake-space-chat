export async function readQrCode(
  pixels: Uint8ClampedArray,
  width: number,
  height: number
): Promise<Uint8Array | null> {
  const { default: jsQR } = await import('jsqr')
  const found = jsQR(pixels, width, height, {
    inversionAttempts: 'dontInvert'
  })
  return found ? new Uint8Array(found.binaryData) : null
}
