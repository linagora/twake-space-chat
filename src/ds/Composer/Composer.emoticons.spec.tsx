/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })

// The text of the composer is a contenteditable: the browser writes the
// page, then says so with an input event
const typeInto = (field: HTMLElement, value: string): void => {
  act(() => {
    field.focus()
  })
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

const caretOffset = (field: HTMLElement): number => {
  const selection = document.getSelection()
  const node = selection?.anchorNode
  if (!node) throw new Error('no caret')
  const range = document.createRange()
  range.selectNodeContents(field)
  range.setEnd(node, selection.anchorOffset)
  return range.toString().length
}

const renderComposer = (onSend = jest.fn()): HTMLElement => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={onSend}
      />
    </ThemeProvider>
  )
  return screen.getByRole('textbox', { name: 'Message' })
}

describe('Composer emoticons', () => {
  it('replaces « ok :D » by « ok 😄 » when a space is typed, the caret after the space', () => {
    const field = renderComposer()
    typeInto(field, 'ok :D')
    expect(field.textContent).toBe('ok :D')

    typeInto(field, 'ok :D ')
    expect(field.textContent).toBe('ok 😄 ')
    expect(caretOffset(field)).toBe('ok 😄 '.length)
  })

  it('replaces it when a new line is typed (Shift+Enter)', () => {
    const field = renderComposer()
    typeInto(field, 'ok :D\n')
    expect(field.textContent).toBe('ok 😄\n')
    expect(caretOffset(field)).toBe('ok 😄\n'.length)
  })

  it('sends « ok 😄 » when Enter follows « ok :D »', () => {
    const onSend = jest.fn()
    const field = renderComposer(onSend)
    typeInto(field, 'ok :D')
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('ok 😄', [])
  })

  it('does not replace an emoticon glued to a word', () => {
    const field = renderComposer()
    typeInto(field, 'http://x:D ')
    expect(field.textContent).toBe('http://x:D ')
  })

  it('does not replace inside inline code', () => {
    const field = renderComposer()
    typeInto(field, '`:D` ')
    expect(field.textContent).toContain(':D')
    expect(field.textContent).not.toContain('😄')
  })

  it('does not replace after text inside an open inline code', () => {
    const field = renderComposer()
    typeInto(field, 'x `a :D ')
    expect(field.textContent).toContain(':D')
    expect(field.textContent).not.toContain('😄')
  })

  it('does not replace inside inline code on Enter either', () => {
    const onSend = jest.fn()
    const field = renderComposer(onSend)
    typeInto(field, 'x `:D')
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('x `:D', [])
  })

  it('does not replace a pasted « :D »', () => {
    const field = renderComposer()
    act(() => {
      field.focus()
    })
    document.getSelection()?.setBaseAndExtent(field, 0, field, 0)
    fireEvent.paste(field, {
      clipboardData: { getData: () => ':D ', files: [] }
    })
    expect(field.textContent).toBe(':D ')
  })
})
