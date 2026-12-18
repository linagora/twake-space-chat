/** @jest-environment jsdom */
import { act, fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { Composer, type ComposerProps } from './Composer'

const formatting = {
  label: 'Formatting',
  labelFor: (format: string) => format,
  codeLabel: 'Code',
  removeCodeLabel: 'Remove the code block',
  linkDialog: {
    title: 'Add a link',
    textLabel: 'Text',
    urlLabel: 'Address',
    invalidLabel: 'Not a web address',
    confirmLabel: 'Add',
    cancelLabel: 'Cancel'
  }
}

const emoji = {
  buttonLabel: 'Emoji',
  picker: () => <input aria-label="Search emoji" />
}

const toHtml = (markdown: string): string | null =>
  markdown.includes('**')
    ? markdown.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    : null

const renderComposer = (props: Partial<ComposerProps> = {}): void => {
  renderWithTheme(
    <Composer
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      onSend={() => undefined}
      formatting={formatting}
      emoji={emoji}
      toHtml={toHtml}
      onAttach={() => undefined}
      {...props}
    />
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const eye = (): HTMLElement => screen.getByTestId('composer-preview-toggle')
const preview = (): HTMLElement => screen.getByTestId('composer-preview')

const typeInto = (value: string): void => {
  act(() => {
    field().focus()
  })
  field().textContent = value
  const node = field().firstChild ?? field()
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field())
}

const isBefore = (a: Node, b: Node): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('Composer, the Markdown preview', () => {
  it('offers an eye button, not pressed, while the field shows the raw Markdown', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')

    expect(eye().tagName).toBe('BUTTON')
    expect(eye().getAttribute('aria-pressed')).toBe('false')
    expect(field().textContent).toBe('Salut **ça va** ?')
    expect(screen.queryByTestId('composer-preview')).toBeNull()
  })

  it('is disabled while the text is empty, enabled once something is typed', () => {
    renderComposer()

    expect(eye().hasAttribute('disabled')).toBe(true)
    typeInto('a')
    expect(eye().hasAttribute('disabled')).toBe(false)
    typeInto('')
    expect(eye().hasAttribute('disabled')).toBe(true)
  })

  it('replaces the field with the message rendered: bold shown as bold, no « ** »', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')

    fireEvent.click(eye())

    expect(eye().getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
    expect(preview().textContent).toBe('Salut ça va ?')
    expect(preview().textContent).not.toContain('**')
    expect(within(preview()).getByText('ça va').tagName).toBe('STRONG')
  })

  it('shows a plain text as it is when there is no Markdown in it', () => {
    renderComposer()
    typeInto('Hello there')

    fireEvent.click(eye())

    expect(preview().textContent).toBe('Hello there')
  })

  it('is read-only: nothing in the preview can be typed into', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')

    fireEvent.click(eye())

    expect(within(preview()).queryByRole('textbox')).toBeNull()
    expect(
      preview().closest('[contenteditable]:not([contenteditable="false"])')
    ).toBeNull()
    expect(
      preview().querySelector(
        '[contenteditable]:not([contenteditable="false"])'
      )
    ).toBeNull()
  })

  it('goes back to editing when the eye is pressed again, text unchanged, focus in the field', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')
    fireEvent.click(eye())

    fireEvent.click(eye())

    expect(eye().getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByTestId('composer-preview')).toBeNull()
    expect(field().textContent).toBe('Salut **ça va** ?')
    expect(document.activeElement).toBe(field())
  })

  it('goes back to editing on a click on the rendered preview, text unchanged, focus in the field', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')
    fireEvent.click(eye())

    fireEvent.click(preview())

    expect(eye().getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByTestId('composer-preview')).toBeNull()
    expect(field().textContent).toBe('Salut **ça va** ?')
    expect(document.activeElement).toBe(field())
  })

  it('stays on the preview when a click ends a text selection inside it', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')
    fireEvent.click(eye())
    document.getSelection()?.selectAllChildren(preview())

    fireEvent.click(preview())

    expect(eye().getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('composer-preview')).toBeTruthy()
    expect(
      document.querySelector('[contenteditable]:not([contenteditable="false"])')
    ).toBeNull()
  })

  it('is off after a send: the emptied field is back and the eye disabled', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    typeInto('Salut **ça va** ?')
    fireEvent.click(eye())

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledWith('Salut **ça va** ?', [])
    expect(screen.queryByTestId('composer-preview')).toBeNull()
    expect(field().textContent).toBe('')
    expect(eye().getAttribute('aria-pressed')).toBe('false')
    expect(eye().hasAttribute('disabled')).toBe(true)
  })

  it('has no eye button without toHtml', () => {
    renderComposer({ toHtml: undefined })
    typeInto('Salut **ça va** ?')

    expect(screen.queryByTestId('composer-preview-toggle')).toBeNull()
  })
})

describe('Composer, where the eye button is', () => {
  const aa = (): HTMLElement =>
    screen.getByRole('button', { name: 'Formatting' })
  const attach = (): HTMLElement => screen.getByTestId('composer-attach')

  const commonRow = (a: HTMLElement, b: HTMLElement): HTMLElement => {
    let row = a.parentElement
    while (row && !row.contains(b)) row = row.parentElement
    if (!row) throw new Error('no common row')
    return row
  }
  const childOf = (row: HTMLElement, el: HTMLElement): Element | null => {
    let child: HTMLElement | null = el
    while (child && child.parentElement !== row) child = child.parentElement
    return child
  }
  const toolRow = (): HTMLElement => commonRow(aa(), attach())

  it('sits in the row of tools, the next one after « Aa »', () => {
    renderComposer()

    const row = toolRow()
    const afterAa = childOf(row, aa())?.nextElementSibling
    expect(afterAa).toBeTruthy()
    expect(childOf(row, eye())).toBe(afterAa)
    expect(screen.getByTestId('composer-bar').contains(eye())).toBe(true)
  })

  it('comes before the smiley, still in the row of tools', () => {
    renderComposer()

    const emojiButton = screen.getByRole('button', { name: 'Emoji' })
    expect(isBefore(eye(), emojiButton)).toBe(true)
    expect(childOf(toolRow(), emojiButton)).toBeTruthy()
  })

  it('is no longer in the row of the text: it comes after the text, not at its top right', () => {
    renderComposer()

    expect(isBefore(field(), eye())).toBe(true)
    const textRow = childOf(screen.getByTestId('composer-field'), field())
    expect(textRow).toBeTruthy()
    expect(textRow?.contains(eye())).toBe(false)
  })

  it('stays in the row of tools, out of the formats, once « Aa » has unfolded them', () => {
    renderComposer()

    fireEvent.click(aa())

    const formats = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(formats.contains(eye())).toBe(false)
    expect(childOf(toolRow(), eye())).toBeTruthy()
    expect(isBefore(aa(), eye())).toBe(true)
  })

  it('stays after « Aa » while the preview shows, to go back', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')

    fireEvent.click(eye())

    const row = toolRow()
    expect(childOf(row, eye())).toBe(childOf(row, aa())?.nextElementSibling)
    expect(isBefore(preview(), eye())).toBe(true)
  })
})
