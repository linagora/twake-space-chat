/** @jest-environment jsdom */
// The Markdown preview of the composer (asked by Clément, 2026-11-25): the
// field shows the raw Markdown (« Salut **ça va** ? »); the eye button
// (aria-pressed) replaces it with the message rendered read-only, as the
// bubble will show it. Pressed again, or a click on the preview, goes back
// to editing, the text unchanged and the focus in the field. Beside « Aa »
// in the new layout, at the end of the formats bar in the classic one.
// Disabled while the text is empty; off after a send; absent without
// `toHtml`.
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

// A stand-in for markdownToHtml: bold only, null for a plain text (the ds
// does not import the domain)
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

/** `a` comes before `b` in the page. */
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
  it('sits in the row of tools beside « Aa », visible while the formats are folded', () => {
    renderComposer()

    const bar = screen.getByTestId('composer-bar')
    const formats = screen.getByTestId('composer-formatting-toggle')
    expect(bar.contains(eye())).toBe(true)
    expect(isBefore(formats, eye())).toBe(true)
    expect(isBefore(eye(), screen.getByTestId('composer-emoji'))).toBe(true)
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
  })

  it('stays visible once « Aa » has unfolded the formats', () => {
    renderComposer()

    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))

    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    expect(screen.getByTestId('composer-bar').contains(eye())).toBe(true)
  })

  it('ends the formats bar of the classic layout', () => {
    renderComposer({ layout: 'classic' })

    const bar = screen.getByRole('toolbar', { name: 'Formatting' })
    const buttons = within(bar).getAllByRole('button')
    expect(buttons.at(-1)).toBe(eye())
  })

  it('renders the message in the classic layout too', () => {
    renderComposer({ layout: 'classic' })
    typeInto('Salut **ça va** ?')

    fireEvent.click(eye())

    expect(within(preview()).getByText('ça va').tagName).toBe('STRONG')
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
  })
})
