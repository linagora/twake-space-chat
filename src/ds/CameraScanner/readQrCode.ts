// The bytes of the QR code in a frame, as they are: a code of a Matrix
// verification is binary, and a text decoder would mangle it. `jsqr` is
// loaded when first needed (a frame is read a few times a second).
export async function readQrCode(
  pixels: Uint8ClampedArray,
  width: number,
  height: number
): Promise<Uint8Array | null> {
  const { default: jsQR } = await import('jsqr')
  const found = jsQR(pixels, width, height, {
    // A code read from a screen is dark on light
    inversionAttempts: 'dontInvert'
  })
  return found ? new Uint8Array(found.binaryData) : null
}
