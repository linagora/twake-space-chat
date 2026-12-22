export interface QrModules {
  size: number
  path: string
}

export async function qrModules(data: Uint8Array): Promise<QrModules> {
  const { default: qrcode } = await import('qrcode-generator')
  const code = qrcode(0, 'L')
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
