/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { ScribeBar } from './ScribeBar'

const theme = createTheme({ cssVariables: true })

const renderScribe = (isOpen: boolean): ReturnType<typeof render> =>
  render(scribeBar(isOpen))

function scribeBar(isOpen: boolean): ReactElement {
  return (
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
  it('writes its options as the chips of the app do', () => {
    renderScribe(true)
    isChipText(screen.getByRole('button', { name: 'shorten' }))
  })

  it('keeps its options out of reach for the length of its exit when it closes, then removes them', () => {
    jest.useFakeTimers()
    const { rerender } = renderScribe(true)

    rerender(scribeBar(false))
    act(() => {
      jest.advanceTimersByTime(70)
    })
    const closing = screen.getByTestId('scribe')
    expect(closing.getAttribute('data-closing')).toBe('true')
    expect(closing.getAttribute('aria-hidden')).toBe('true')

    act(() => {
      jest.advanceTimersByTime(190)
    })
    expect(screen.queryByTestId('scribe')).toBeNull()
    jest.useRealTimers()
  })
})
