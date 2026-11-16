/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })

// Issue #1155 (Clément, 2026-11-16): an expand button gives the field about
// 60% of the viewport instead of the 8-row cap; a second click collapses it;
// sending collapses it. The button is always visible (simplest).
// Props the need implies: expandLabel (translated) and onExpandChange.
const renderComposer = (
  props: Partial<Parameters<typeof Composer>[0]> = {}
): void => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        expandLabel="Expand the message field"
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

const typeInto = (value: string): void => {
  const field = screen.getByRole('textbox', { name: 'Message' })
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

const maxHeight = (): string =>
  getComputedStyle(screen.getByRole('textbox', { name: 'Message' })).maxHeight

const expandButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Expand the message field' })

describe('Composer expand button (#1155)', () => {
  it('offers a named expand button, not pressed at first', () => {
    renderComposer()
    expect(expandButton().getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps the 8-row cap until the button is used', () => {
    renderComposer()
    expect(maxHeight()).toMatch(/8\s*\*\s*1lh/)
  })

  it('lifts the cap to about 60% of the viewport when expanded, and restores it on a second click', () => {
    renderComposer()
    const button = expandButton()
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(maxHeight()).toMatch(/60\s*(vh|dvh|svh)/)

    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(maxHeight()).toMatch(/8\s*\*\s*1lh/)
  })

  it('tells its owner when the state changes', () => {
    const onExpandChange = jest.fn()
    renderComposer({ onExpandChange })
    fireEvent.click(expandButton())
    fireEvent.click(expandButton())
    expect(onExpandChange.mock.calls).toEqual([[true], [false]])
  })

  it('collapses after the message is sent', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    fireEvent.click(expandButton())
    typeInto('a long message')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalled()
    expect(expandButton().getAttribute('aria-pressed')).toBe('false')
    expect(maxHeight()).toMatch(/8\s*\*\s*1lh/)
  })
})
