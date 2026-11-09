/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { ScribeBar } from './ScribeBar'

const theme = createTheme({ cssVariables: true })

const renderScribe = (isOpen: boolean): void => {
  render(
    <ThemeProvider theme={theme}>
      <ScribeBar
        options={[{ name: 'shorten' }]}
        label="Scribe"
        optionsLabel="Scribe options"
        labelFor={name => name}
        iconFor={() => null}
        isOpen={isOpen}
        onToggle={() => undefined}
        disabled={false}
        isBusy={false}
        onPick={() => undefined}
      />
    </ThemeProvider>
  )
}

// The chip of Library Twake, as in the filters of the room list: 12 px
// medium, 0.5 px of letter spacing
const isChipText = (element: HTMLElement): void => {
  const style = getComputedStyle(element)
  expect(['0.75rem', '12px']).toContain(style.fontSize)
  expect(style.fontWeight).toBe('500')
  expect(style.letterSpacing).toBe('0.5px')
}

describe('ScribeBar', () => {
  it('writes « Scribe » as the chips of the app do', () => {
    renderScribe(false)
    isChipText(screen.getByRole('button', { name: 'Scribe' }))
  })

  it('writes its options as the chips of the app do', () => {
    renderScribe(true)
    isChipText(screen.getByRole('button', { name: 'shorten' }))
  })

  it('draws the Assistant icon of the chip at 16 px', () => {
    renderScribe(false)
    const icon = screen
      .getByRole('button', { name: 'Scribe' })
      .querySelector('svg')
    expect(icon?.getAttribute('width')).toBe('16')
    expect(icon?.getAttribute('height')).toBe('16')
  })
})
