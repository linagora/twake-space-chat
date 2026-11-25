/** @jest-environment jsdom */
// The Markdown preview of the composer (asked by Clément, 2026-11-25): the
// field shows the raw Markdown (« Salut **ça va** ? »); the eye button
// (aria-pressed) replaces it with the message rendered read-only, as the
// bubble will show it. Pressed again, or a click on the preview, goes back
// to editing, the text unchanged and the focus in the field. In the
// top-right corner of the field, above Send, in both layouts (Clément,
// 2026-11-25, replaces « after Aa » / « last of the classic bar » of D803).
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
  // Clément, 2026-11-25: « L'oeil doit être dans le coin en haut à droite,
  // au-dessus du bouton bleu d'envoi. » In the rounded field, on its top
  // edge, out of the row of tools and of the formats bar. jsdom has no
  // layout: the pixels are checked by composer-preview.e2e.ts.
  const fieldBox = (): HTMLElement => screen.getByTestId('composer-field')

  it('sits in the field, out of the row of tools, no longer after « Aa »', () => {
    renderComposer()

    expect(fieldBox().contains(eye())).toBe(true)
    expect(screen.getByTestId('composer-bar').contains(eye())).toBe(false)
  })

  it('comes before the text, at the top of the field', () => {
    renderComposer()

    expect(isBefore(eye(), field())).toBe(true)
  })

  it('stays out of the formats once « Aa » has unfolded them', () => {
    renderComposer()

    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))

    const formats = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(formats.contains(eye())).toBe(false)
    expect(screen.getByTestId('composer-bar').contains(eye())).toBe(false)
    expect(fieldBox().contains(eye())).toBe(true)
  })

  it('stays in the same place while the preview shows, before it, to go back', () => {
    renderComposer()
    typeInto('Salut **ça va** ?')

    fireEvent.click(eye())

    expect(fieldBox().contains(eye())).toBe(true)
    expect(fieldBox().contains(preview())).toBe(true)
    expect(isBefore(eye(), preview())).toBe(true)
    expect(screen.getByTestId('composer-bar').contains(eye())).toBe(false)
  })

  it('sits in the field of the classic layout too, out of its formats bar', () => {
    renderComposer({ layout: 'classic' })

    const formats = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(formats.contains(eye())).toBe(false)
    expect(fieldBox().contains(eye())).toBe(true)
    expect(isBefore(eye(), field())).toBe(true)
  })

  // 0.18.0 drew the eye at the left of the row (Clément, 2026-11-25): the
  // row places its direct children, so the child that holds the eye is the
  // one read, not the button inside it
  const placeOfEye = (): { item: HTMLElement; row: HTMLElement } => {
    let item = eye()
    while (item.parentElement && !item.parentElement.contains(field()))
      item = item.parentElement
    const row = item.parentElement
    if (!row) throw new Error('the eye is not in the row of the text')
    return { item, row }
  }
  const orderOf = (element: Element): number =>
    Number(getComputedStyle(element).order || '0')

  it.each(['new', 'classic'] as const)(
    'is drawn last of the row of the text, at its right (%s layout)',
    layout => {
      renderComposer({ layout })

      const { item, row } = placeOfEye()
      const others = [...row.children].filter(child => child !== item)
      expect(getComputedStyle(row).display).toBe('flex')
      expect(others.length).toBeGreaterThan(0)
      expect(orderOf(item)).toBeGreaterThan(Math.max(...others.map(orderOf)))
    }
  )

  it.each(['new', 'classic'] as const)(
    'is drawn at the top of the row of the text (%s layout)',
    layout => {
      renderComposer({ layout })

      expect(getComputedStyle(placeOfEye().item).alignSelf).toBe('flex-start')
    }
  )

  it('renders the message in the classic layout too', () => {
    renderComposer({ layout: 'classic' })
    typeInto('Salut **ça va** ?')

    fireEvent.click(eye())

    expect(within(preview()).getByText('ça va').tagName).toBe('STRONG')
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
  })
})
