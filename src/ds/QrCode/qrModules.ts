// The modules of a QR code holding bytes, as an SVG path: one square per
// dark module on a grid of `size` × `size`.
export interface QrModules {
  size: number
  path: string
}

export async function qrModules(data: Uint8Array): Promise<QrModules> {
  const { default: qrcode } = await import('qrcode-generator')
  // Type 0 picks the smallest version that fits; L: the code is read from
  // a screen, not a crumpled label
  const code = qrcode(0, 'L')
  // 'Byte' takes the low byte of every character: raw bytes as they are
  code.addData(String.fromCharCode(...data), 'Byte')
  code.make()
  const size = code.getModuleCount()
  const squares: string[] = []
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (code.isDark(row, column)) {
        squares.push(`M${String(column)} ${String(row)}h1v1h-1z`)
      }
    }
  }
  return { size, path: squares.join('') }
}
