/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Arriving } from './Arriving'

const theme = createTheme({
  cssVariables: true,
  colorSchemes: { light: true, dark: true }
})

describe('Arriving', () => {
  it('plays an entrance of the given length on what it holds, inline or as a block', () => {
    render(
      <ThemeProvider theme={theme}>
        <Arriving from="scale(0.9)" ms={150} isInline data-testid="tick">
          copied
        </Arriving>
        <Arriving from="translateY(-100%)" ms={250} data-testid="banner">
          call
        </Arriving>
      </ThemeProvider>
    )

    const tick = screen.getByTestId('tick')
    expect(tick.tagName).toBe('SPAN')
    expect(tick.textContent).toBe('copied')
    const banner = screen.getByTestId('banner')
    expect(banner.tagName).toBe('DIV')
    // jsdom does not compute an animation: the styles written say it
    const styles = [...document.styleSheets]
      .flatMap(sheet => [...sheet.cssRules])
      .map(rule => rule.cssText)
      .join('')
    expect(styles).toContain('scale(0.9)')
    expect(styles).toContain('150ms')
    expect(styles).toContain('translateY(-100%)')
    expect(styles).toContain('250ms')
  })
})
