import {
  ACCESSIBLE_THEME,
  HIGH_CONTRAST_DARK,
  HIGH_CONTRAST_LIGHT
} from './theme'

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

describe('the floating pills of the header keep an edge', () => {
  const PILLS = ['header-actions', 'pinned-chip']
  const rules = ACCESSIBLE_THEME.components?.MuiCssBaseline
    ?.styleOverrides as Record<string, Record<string, unknown>>

  it.each(PILLS)(
    'draws %s with a 1px outline in the divider colour in high contrast',
    pill => {
      const rule = Object.entries(rules).find(
        ([selector]) =>
          selector.includes(`[data-testid="${pill}"]`) &&
          selector.includes('html[data-contrast="more"]')
      )?.[1]
      expect(rule).toBeDefined()
      expect(String(rule?.outline)).toMatch(
        /^1px solid var\(--twake-palette-divider\)$/
      )
    }
  )

  it.each(PILLS)(
    'draws %s with a 1px CanvasText outline where the system drops shadows',
    pill => {
      const forced = rules['@media (forced-colors: active)'] ?? {}
      const rule = Object.entries(forced).find(([selector]) =>
        selector.includes(`[data-testid="${pill}"]`)
      )?.[1] as Record<string, unknown> | undefined
      expect(rule).toBeDefined()
      expect(String(rule?.outline)).toBe('1px solid CanvasText')
    }
  )
})
