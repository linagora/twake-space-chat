/** @jest-environment jsdom */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The page on a phone (Emil skills audit, mobile-native §3, §7, §10, Dxxx):
// it reaches under the notch and pads itself back with the safe areas, the
// keyboard of Android shrinks the layout instead of sliding the page up, and
// the bar of the browser takes the colour of the theme, light or dark.
const page = new DOMParser().parseFromString(
  readFileSync(join(__dirname, '../../public/index.html'), 'utf8'),
  'text/html'
)

/** The settings of the viewport meta, `key=value` each. */
const viewport = new Map(
  (page.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '')
    .split(',')
    .map(part => part.trim().split('=') as [string, string])
)

describe('public/index.html', () => {
  it('reaches under the notch and the home indicator (viewport-fit=cover)', () => {
    expect(viewport.get('viewport-fit')).toBe('cover')
  })

  it('lets the keyboard of Android shrink the layout (interactive-widget=resizes-content)', () => {
    expect(viewport.get('interactive-widget')).toBe('resizes-content')
  })

  it('keeps the page zoomable', () => {
    expect(viewport.get('width')).toBe('device-width')
    expect(viewport.has('maximum-scale')).toBe(false)
    expect(viewport.get('user-scalable')).not.toBe('no')
  })

  it('gives the bar of the browser one colour for the light scheme and another for the dark one', () => {
    const colourFor = (scheme: string): string | null | undefined =>
      [...page.querySelectorAll('meta[name="theme-color"]')]
        .find(meta =>
          (meta.getAttribute('media') ?? '').includes(
            `prefers-color-scheme: ${scheme}`
          )
        )
        ?.getAttribute('content')

    const light = colourFor('light')
    const dark = colourFor('dark')
    expect(light).toBeTruthy()
    expect(dark).toBeTruthy()
    expect(dark).not.toBe(light)
  })
})
