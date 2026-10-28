import { HIGH_CONTRAST_DARK, HIGH_CONTRAST_LIGHT } from './theme'

function luminance(hex: string | undefined): number {
  // A token missing from the palette fails the test, never passes as black
  if (hex === undefined) throw new Error('missing colour')
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function ratio(a: string | undefined, b: string | undefined): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('high-contrast palette', () => {
  const L = HIGH_CONTRAST_LIGHT
  const D = HIGH_CONTRAST_DARK

  it('keeps body text at 7:1 or more in the light scheme', () => {
    expect(ratio(L['text-primary'], '#FFFFFF')).toBeGreaterThanOrEqual(7)
    expect(ratio(L['text-secondary'], '#FFFFFF')).toBeGreaterThanOrEqual(7)
    expect(ratio(L['text-secondary'], '#E8F1FF')).toBeGreaterThanOrEqual(7)
    expect(ratio('#FFFFFF', L['primary-main'])).toBeGreaterThanOrEqual(7)
    expect(ratio('#FFFFFF', L['error-main'])).toBeGreaterThanOrEqual(7)
    expect(ratio(L['primary-dark'], L['primary-light'])).toBeGreaterThanOrEqual(
      7
    )
  })

  it('keeps body text at 7:1 or more in the dark scheme', () => {
    const paper = D['background-paper']
    expect(ratio(D['text-primary'], paper)).toBeGreaterThanOrEqual(7)
    expect(ratio(D['text-secondary'], paper)).toBeGreaterThanOrEqual(7)
    expect(ratio(D['primary-main'], paper)).toBeGreaterThanOrEqual(7)
    expect(
      ratio(D['primary-contrastText'], D['primary-main'])
    ).toBeGreaterThanOrEqual(7)
    expect(
      ratio(D['error-contrastText'], D['error-main'])
    ).toBeGreaterThanOrEqual(7)
  })

  it('draws edges at 3:1 or more', () => {
    expect(ratio(L.divider, '#FFFFFF')).toBeGreaterThanOrEqual(3)
    expect(ratio(D.divider, D['background-paper'])).toBeGreaterThanOrEqual(3)
  })
})
