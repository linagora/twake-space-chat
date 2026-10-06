/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })

const renderComposer = (
  props: Partial<Parameters<typeof Composer>[0]> = {}
): void => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Text message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

describe('Composer', () => {
  it('asks to correct the last message on ↑ when it is empty, not when it holds text', () => {
    const onEditLast = jest.fn(() => true)
    renderComposer({ onEditLast })
    const input = screen.getByRole('textbox', { name: 'Text message' })

    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(onEditLast).toHaveBeenCalledTimes(1)

    fireEvent.change(input, { target: { value: 'typing' } })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(onEditLast).toHaveBeenCalledTimes(1)
  })

  it('makes a new line on Enter inside a code block instead of sending', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    const input = screen.getByRole('textbox', { name: 'Text message' })

    fireEvent.change(input, {
      target: { value: '```\ncode', selectionStart: 9 }
    })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'plain' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('plain', [])
  })
})
