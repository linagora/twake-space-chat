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

  it('formats the selection from the toolbar and from a shortcut', () => {
    const onFormat = jest.fn()
    renderComposer({
      formatting: { label: 'Formatting', labelFor: f => f, onFormat }
    })
    const input = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Text message'
    })
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()

    fireEvent.change(input, { target: { value: 'hello' } })
    input.setSelectionRange(0, 5)
    fireEvent.click(screen.getByRole('button', { name: 'bold' }))
    expect(input.value).toBe('**hello**')
    expect(onFormat).toHaveBeenLastCalledWith('bold', 'pointer')

    input.setSelectionRange(9, 9)
    fireEvent.keyDown(input, {
      key: 'c',
      code: 'KeyC',
      ctrlKey: true,
      metaKey: true,
      altKey: true,
      shiftKey: true
    })
    fireEvent.keyDown(input, {
      key: 'c',
      code: 'KeyC',
      ctrlKey: true,
      altKey: true,
      shiftKey: true
    })
    expect(input.value).toBe('**hello**\n```\n\n```')
    expect(onFormat).toHaveBeenLastCalledWith('code_block', 'keyboard')
  })
})
