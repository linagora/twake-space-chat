/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { ScribeToggle } from './ScribeBar'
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

jest.mock('../AssistantIcon/AssistantIcon', () => ({
  AssistantIcon: ({ isStill }: { isStill?: boolean }) => (
    <span data-testid="assistant-icon" data-still={String(Boolean(isStill))} />
  )
}))

describe('ScribeToggle in the Compact composer', () => {
  const toggle = (isOpen: boolean): ReactElement => (
    <ThemeProvider theme={theme}>
      <ScribeToggle
        layout="compact"
        label="Scribe"
        isOpen={isOpen}
        controls="x"
        isBusy={false}
        onToggle={() => undefined}
      />
    </ThemeProvider>
  )

  it('keeps its star still while its options are open', () => {
    const { rerender } = render(toggle(false))
    expect(screen.getByTestId('assistant-icon').dataset.still).toBe('false')

    rerender(toggle(true))

    expect(screen.getByTestId('assistant-icon').dataset.still).toBe('true')
  })

  it('has the opened background of « Aa »: primary at 12 %', () => {
    render(toggle(true))
    const style = getComputedStyle(
      screen.getByRole('button', { name: 'Scribe' })
    )

    expect(style.backgroundColor).toContain('0.12')
    expect(style.backgroundColor).toContain('primary-main')
  })
})
