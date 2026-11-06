/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { markdownHtml, MarkdownField, type FieldHandle } from './MarkdownField'

describe('markdownHtml', () => {
  it('draws inline code as a chip, its backticks kept for the offsets', () => {
    expect(markdownHtml('see `a<b` now')).toBe(
      'see <span data-tick="">`</span><code>a&lt;b</code><span data-tick="">`</span> now'
    )
  })

  it('leaves fences and code across lines as text', () => {
    expect(markdownHtml('```js')).toBe('```js')
    expect(markdownHtml('`a\nb`')).toBe('`a\nb`')
  })

  it('draws empty code as an empty chip, as the code button opens it', () => {
    expect(markdownHtml('a `` b')).toBe(
      'a <span data-tick="">`</span><code></code><span data-tick="">`</span> b'
    )
  })

  it('ends an empty last line with a break, so that it shows', () => {
    expect(markdownHtml('')).toBe('<br>')
    expect(markdownHtml('hi\n')).toBe('hi\n<br>')
  })
})

describe('MarkdownField', () => {
  const theme = createTheme({ cssVariables: true })
  const moveCaret = (field: HTMLElement, at: number): void => {
    act(() => {
      const node = field.firstChild ?? field
      document.getSelection()?.setBaseAndExtent(node, at, node, at)
      document.dispatchEvent(new Event('selectionchange'))
    })
  }

  // The composer reads and moves the field through its handle, and follows
  // the caret the user moves (for an emoji or a mention put at the caret)
  it('hands a live handle while shown, and nothing once gone', () => {
    const handles: (FieldHandle | null)[] = []
    const onSelect = jest.fn()
    const field = (value: string): ReactElement => (
      <ThemeProvider theme={theme}>
        <MarkdownField
          value={value}
          maxRows={8}
          // A new function at each render, as the composer passes it
          inputRef={handle => {
            handles.push(handle)
          }}
          onChange={() => undefined}
          onSelect={onSelect}
          aria={{ 'aria-label': 'Message' }}
          testId="field"
        />
      </ThemeProvider>
    )
    const { rerender, unmount } = render(field('hello'))
    rerender(field('hello world'))
    rerender(field('hello world'))

    const handle = handles.at(-1)
    expect(handle?.value).toBe('hello world')
    const element = screen.getByRole('textbox', { name: 'Message' })
    act(() => {
      handle?.focus()
    })
    expect(document.activeElement).toBe(element)
    moveCaret(element, 5)
    expect(onSelect).toHaveBeenLastCalledWith(5)
    act(() => {
      handle?.setSelectionRange(2, 2)
    })
    expect(handle?.selectionStart).toBe(2)

    unmount()
    expect(handles.at(-1)).toBeNull()
    // No listener left behind
    onSelect.mockClear()
    document.dispatchEvent(new Event('selectionchange'))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('reports the caret only while it is in the field', () => {
    const onSelect = jest.fn()
    render(
      <ThemeProvider theme={theme}>
        <MarkdownField
          value="hello"
          maxRows={8}
          inputRef={() => undefined}
          onChange={() => undefined}
          onSelect={onSelect}
          aria={{ 'aria-label': 'Message' }}
          testId="field"
        />
      </ThemeProvider>
    )
    const element = screen.getByRole('textbox', { name: 'Message' })
    moveCaret(element, 3)
    expect(onSelect).not.toHaveBeenCalled()

    act(() => {
      element.focus()
    })
    moveCaret(element, 3)
    expect(onSelect).toHaveBeenLastCalledWith(3)
  })
})
