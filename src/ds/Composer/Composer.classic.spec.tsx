/** @jest-environment jsdom */
// The classic composer (need of Clément, 2026-11-13): the one of before
// « one row of small tools under the field » (#1217), kept as a choice of
// Settings › Appearance. A bar of formats over the text with the Scribe on
// its left, the lists in it, no « Aa », and a round Send / microphone button
// outside the field. It keeps every current feature of the composer.
// The new composer, the default, is pinned by Composer.layout.spec.tsx.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { Composer, type ComposerProps } from './Composer'

const everyMedia = {
  matches: true,
  addListener: () => undefined,
  removeListener: () => undefined,
  addEventListener: () => undefined,
  removeEventListener: () => undefined
}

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

const scribe = {
  label: 'Scribe',
  optionsLabel: 'Scribe options',
  options: [
    { name: 'correct-grammar' },
    { name: 'translate', options: [{ name: 'translate-french' }] }
  ],
  labelFor: (name: string) => name,
  iconFor: () => null,
  onPick: () => Promise.resolve('')
}

const emoji = {
  buttonLabel: 'Emoji',
  picker: () => <input aria-label="Search emoji" />
}

const everything = (): Partial<ComposerProps> => ({
  onAttach: () => undefined,
  voice: { label: 'Record', onClick: () => undefined },
  formatting,
  scribe,
  emoji
})

const renderComposer = (props: Partial<ComposerProps> = {}): void => {
  renderWithTheme(
    <Composer
      layout="classic"
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      onSend={() => undefined}
      {...props}
    />
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name })
const bar = (): HTMLElement =>
  screen.getByRole('toolbar', { name: 'Formatting' })

const selectIn = (start: number, end: number): void => {
  const node = field().firstChild ?? field()
  document.getSelection()?.setBaseAndExtent(node, start, node, end)
}
const typeInto = (value: string): void => {
  field().focus()
  field().textContent = value
  selectIn(value.length, value.length)
  fireEvent.input(field())
}

/** `a` comes before `b` in the page. */
const isBefore = (a: Node, b: Node): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

const photo = {
  id: 'a',
  name: 'photo.png',
  kind: 'image' as const,
  src: 'blob:photo'
}
const attachments = {
  items: [photo],
  openLabel: (name: string) => `Open ${name}`,
  removeLabel: (name: string) => `Remove ${name}`,
  onOpen: () => undefined,
  onRemove: () => undefined
}

describe('classic Composer, its bar of formats', () => {
  it('shows the bar of formats over the text from the start, with no « Aa » to unfold it', () => {
    renderComposer(everything())

    expect(bar()).toBeTruthy()
    expect(isBefore(bar(), field())).toBe(true)
    expect(bar().contains(field())).toBe(false)
    expect(screen.queryByRole('button', { name: 'Formatting' })).toBeNull()
    expect(screen.queryByTestId('composer-formatting-toggle')).toBeNull()
  })

  it('holds every format: emphasis, link, bulleted and numbered lists, quote, code and code block', () => {
    renderComposer(everything())

    for (const format of [
      'bold',
      'italic',
      'underline',
      'strike',
      'link',
      'bullet_list',
      'ordered_list',
      'quote',
      'code',
      'code_block'
    ])
      expect(within(bar()).getByRole('button', { name: format })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'More formats' })).toBeNull()
  })

  it('has the Scribe on the left of the formats, in the same bar', () => {
    renderComposer(everything())

    const toggle = button('Scribe')
    expect(toggle.textContent).not.toBe('')
    expect(
      isBefore(toggle, within(bar()).getByRole('button', { name: 'bold' }))
    ).toBe(true)
    expect(isBefore(toggle, field())).toBe(true)
  })

  it('has no bar without formatting offered by the app', () => {
    renderComposer({ ...everything(), formatting: undefined })

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
  })

  it('formats the selection from the bar and from a shortcut', () => {
    renderComposer(everything())
    typeInto('hello')
    selectIn(0, 5)

    fireEvent.click(button('bold'))

    expect(field().textContent).toBe('**hello**')
    selectIn(9, 9)
    fireEvent.keyDown(field(), {
      key: 'c',
      code: 'KeyC',
      ctrlKey: true,
      altKey: true,
      shiftKey: true
    })
    // The code block is a card of its own, its fences out of the text
    expect(field().textContent).toBe('**hello**')
    expect(screen.getByRole('textbox', { name: 'Code' })).toBeTruthy()
  })

  it('makes a bulleted list and a numbered list from the bar', () => {
    renderComposer(everything())
    typeInto('one\ntwo')
    selectIn(0, 7)

    fireEvent.click(button('bullet_list'))
    expect(field().textContent).toBe('- one\n- two')

    typeInto('one\ntwo')
    selectIn(0, 7)
    fireEvent.click(button('ordered_list'))
    expect(field().textContent).toBe('1. one\n2. two')
  })

  it('adds a link through the dialog', () => {
    renderComposer(everything())
    typeInto('see docs')
    selectIn(4, 8)

    fireEvent.click(button('link'))
    expect(screen.getByLabelText<HTMLInputElement>('Text').value).toBe('docs')
    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: 'www.a.b' }
    })
    fireEvent.click(button('Add'))

    expect(field().textContent).toBe('see [docs](https://www.a.b)')
  })
})

describe('classic Composer, the Scribe', () => {
  it('unfolds its options in place of the formats, and replaces the text with its answer', async () => {
    const onPick = jest.fn<Promise<string | null>, [string, string]>(() =>
      Promise.resolve('Bonjour le monde\n')
    )
    renderComposer({ ...everything(), scribe: { ...scribe, onPick } })
    const toggle = button('Scribe')

    fireEvent.click(toggle)

    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    // Nothing to work on yet
    expect(
      button('correct-grammar').hasAttribute('disabled') ||
        button('correct-grammar').getAttribute('aria-disabled') === 'true'
    ).toBe(true)

    typeInto('helo world')
    fireEvent.click(button('translate'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'translate-french' }))
    expect(onPick).toHaveBeenCalledWith('translate-french', 'helo world')
    await act(() => Promise.resolve())
    expect(field().textContent).toBe('Bonjour le monde')

    fireEvent.click(toggle)
    expect(bar()).toBeTruthy()
  })

  it('shows no Scribe when the app offers none', () => {
    renderComposer({ ...everything(), scribe: undefined })

    expect(screen.queryByRole('button', { name: 'Scribe' })).toBeNull()
    expect(bar()).toBeTruthy()
  })
})

describe('classic Composer, Send and the microphone', () => {
  it('shows the microphone while empty, Send from the first character, never both', () => {
    renderComposer(everything())
    expect(button('Record')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()

    typeInto('hi')

    expect(button('Send')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('draws them at the right, outside the field that holds « + » and the smiley', () => {
    renderComposer(everything())
    const pill = screen.getByTestId('composer-field')

    expect(pill.contains(field())).toBe(true)
    expect(pill.contains(button('Attach'))).toBe(true)
    expect(pill.contains(button('Emoji'))).toBe(true)
    expect(pill.contains(button('Record'))).toBe(false)
    expect(isBefore(field(), button('Record'))).toBe(true)

    typeInto('hi')

    expect(pill.contains(button('Send'))).toBe(false)
    expect(isBefore(field(), button('Send'))).toBe(true)
  })

  // Optical size (Clément, 2026-11-16): at 20 px the ink of Send matches
  // Smiley and Attach; the microphone stays 24 px.
  it('draws Send as a 20 px icon and the microphone as a 24 px one', () => {
    renderComposer(everything())
    const glyph = (name: string): string | null | undefined =>
      button(name).querySelector('svg')?.getAttribute('width')
    expect(glyph('Record')).toBe('24')

    typeInto('hi')

    expect(glyph('Send')).toBe('20')
  })

  it('sends the text with the Send button', () => {
    const onSend = jest.fn()
    renderComposer({ ...everything(), onSend })
    typeInto('hello')

    fireEvent.click(button('Send'))

    expect(onSend).toHaveBeenCalledWith('hello', [])
  })

  it('shows Send, ready to use, for a file waiting with an empty field', () => {
    renderComposer({ ...everything(), attachments })

    expect(button('Send').hasAttribute('disabled')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('keeps Send, disabled, for an empty field without the microphone', () => {
    renderComposer({ ...everything(), voice: undefined })

    expect(button('Send').hasAttribute('disabled')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })
})

describe('classic Composer, the features of today', () => {
  it('opens the picker of emojis and GIFs from the smiley', () => {
    renderComposer(everything())

    fireEvent.click(button('Emoji'))

    expect(screen.getByRole('textbox', { name: 'Search emoji' })).toBeTruthy()
  })

  it('picks a file at once from « + » alone', () => {
    const pick = jest.spyOn(HTMLInputElement.prototype, 'click')
    renderComposer(everything())

    fireEvent.click(button('Attach'))

    expect(pick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    pick.mockRestore()
  })

  it('offers Drive, a poll and a meeting in the menu of « + »', () => {
    const openMeeting = jest.fn()
    renderComposer({
      ...everything(),
      computerLabel: 'From this computer',
      drive: { label: 'From Twake Drive', onClick: () => undefined },
      poll: { label: 'Poll', onClick: () => undefined },
      meeting: { label: 'Meeting', onClick: openMeeting }
    })

    fireEvent.click(button('Attach'))
    expect(screen.getByRole('menuitem', { name: 'From this computer' }))
    expect(screen.getByRole('menuitem', { name: 'From Twake Drive' }))
    expect(screen.getByRole('menuitem', { name: 'Poll' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Meeting' }))

    expect(openMeeting).toHaveBeenCalledTimes(1)
  })

  it('keeps the reply above the text, with its cancel button', () => {
    const onCancel = jest.fn()
    renderComposer({
      ...everything(),
      context: {
        title: 'Reply to Ada',
        text: 'Hi',
        cancelLabel: 'Cancel the reply',
        onCancel
      }
    })

    expect(isBefore(screen.getByTestId('composer-context'), field())).toBe(true)
    fireEvent.click(button('Cancel the reply'))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('keeps the tiles of the files above the text', () => {
    renderComposer({ ...everything(), attachments })

    expect(isBefore(screen.getByTestId('composer-attachments'), field())).toBe(
      true
    )
  })

  it('sends with Enter, and makes a new line with Shift+Enter', () => {
    const onSend = jest.fn()
    renderComposer({ ...everything(), onSend })
    typeInto('hello')

    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true })
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(onSend).toHaveBeenCalledWith('hello', [])
  })
})

describe('classic Composer, on a phone', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  it('has no bar of formats, and the Scribe is an icon that opens its options', async () => {
    const onPick = jest.fn<Promise<string | null>, [string, string]>(() =>
      Promise.resolve('Hello')
    )
    renderComposer({ ...everything(), scribe: { ...scribe, onPick } })
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'bold' })).toBeNull()

    const toggle = button('Scribe')
    // An icon: its name is no text on the screen
    expect(toggle.textContent).toBe('')
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
    fireEvent.click(toggle)
    expect(screen.getByRole('group', { name: 'Scribe options' })).toBeTruthy()

    typeInto('helo')
    fireEvent.click(button('correct-grammar'))
    expect(onPick).toHaveBeenCalledWith('correct-grammar', 'helo')
    await act(() => Promise.resolve())
    expect(field().textContent).toBe('Hello')

    fireEvent.click(toggle)
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
  })

  it('shows no row over the text without a Scribe', () => {
    renderComposer({ ...everything(), scribe: undefined })

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Scribe' })).toBeNull()
  })
})

describe('Composer, the layout it is given', () => {
  it('is the new one without a choice: the row under the text, « Aa », no list', () => {
    renderComposer({ ...everything(), layout: undefined })

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(button('Formatting').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button('Formatting'))
    expect(screen.queryByRole('button', { name: 'bullet_list' })).toBeNull()
  })

  it('is the new one when it is asked for', () => {
    renderComposer({ ...everything(), layout: 'new' })

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(button('Formatting')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
  })
})

describe('classic Composer, its text field keeps the size of before', () => {
  // The compact composer trims the field (10 px above, 6 below, 36 px high);
  // First non-empty value: jsdom gives '' where the shorthand holds the number.
  const firstSet = (...values: (string | undefined)[]): string =>
    values.find(Boolean) ?? ''

  // the classic one was not asked to change: 10 px above and below, 40 px high.
  it('has 10 px above and below the text and is 40 px high at least', () => {
    renderComposer(everything())
    const style = getComputedStyle(field())
    // jsdom may keep only the shorthand: « top right bottom left »
    const [top, , bottom] = style.padding.split(' ')

    expect(style.paddingTop || top).toBe('10px')
    expect(firstSet(style.paddingBottom, bottom, top)).toBe('10px')
    expect(style.minHeight).toBe('40px')
  })
})
