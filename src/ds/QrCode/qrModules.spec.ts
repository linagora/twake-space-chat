import { qrModules } from './qrModules'

describe('qrModules', () => {
  it('draws a code with its finder pattern from raw bytes', async () => {
    const bytes = new Uint8Array(120).map((_, index) => (index * 37) % 256)

    const { size, path } = await qrModules(bytes)

    expect(size).toBeGreaterThanOrEqual(21)
    expect((size - 21) % 4).toBe(0)
    expect(path).toContain('M0 0h1v1h-1z')
    expect(path).toContain('M6 0h1v1h-1z')
    expect(path).not.toContain('M1 1h1v1h-1z')
    expect(path).toContain('M3 3h1v1h-1z')
  })

  it('draws the same code for the same bytes', async () => {
    const bytes = new Uint8Array([77, 65, 84, 82, 73, 88, 2, 0, 255, 128])

    expect(await qrModules(bytes)).toEqual(await qrModules(bytes))
  })
})
