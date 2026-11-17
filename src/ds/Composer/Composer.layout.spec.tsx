/** @jest-environment jsdom */
// The composer as Slack draws it (need of 2026-11-13, mockup validated by
// Clément): the text field on top, one row of small icons under it, in this
// order: « + », Scribe, « Aa », the smiley, then at the far right the
// microphone while there is nothing to send, Send once there is. No bar of
// formats above the field: « Aa » and Scribe unfold their tools in the row,
// one at a time.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { px } from '@/test/cssPx'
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
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      onSend={() => undefined}
      {...props}
    />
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

const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name })
const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })

/** `a` comes before `b` in the page. */
const isBefore = (a: Node, b: Node): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

/** The nearest ancestor that scrolls sideways, if any. */
const scrollingAncestor = (node: HTMLElement): HTMLElement | null => {
  for (let up = node.parentElement; up; up = up.parentElement)
    if (['auto', 'scroll'].includes(getComputedStyle(up).overflowX)) return up
  return null
}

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

describe('Composer, Send and the microphone', () => {
  it('shows no Send button while the field is empty and nothing is attached', () => {
    renderComposer(everything())

    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
    expect(screen.queryByTestId('composer-send')).toBeNull()
  })

  it('shows the microphone while there is nothing to send', () => {
    renderComposer(everything())

    expect(button('Record')).toBeTruthy()
  })

  it('shows neither Send nor the microphone when the app offers no voice message and the field is empty', () => {
    renderComposer({ ...everything(), voice: undefined })

    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('swaps the microphone for Send at the first character', () => {
    renderComposer(everything())

    typeInto('h')

    expect(button('Send')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('brings the microphone back when the text is erased', () => {
    renderComposer(everything())
    typeInto('hello')

    typeInto('')

    expect(button('Record')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
  })

  it('sends the text with the Send button that appeared', () => {
    const onSend = jest.fn()
    renderComposer({ ...everything(), onSend })
    typeInto('hello')

    fireEvent.click(button('Send'))

    expect(onSend).toHaveBeenCalledWith('hello', [])
  })

  it('shows Send, ready to use, for a file waiting with an empty field, and no microphone', () => {
    renderComposer({ ...everything(), attachments })

    expect(button('Send').hasAttribute('disabled')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('keeps Send at the far right of the row, after the smiley', () => {
    renderComposer(everything())
    typeInto('hello')

    expect(isBefore(button('Emoji'), button('Send'))).toBe(true)
  })
})

describe('Composer, the formats behind « Aa »', () => {
  it('draws no bar of formats by default', () => {
    renderComposer(everything())

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'bold' })).toBeNull()
  })

  it('has a button named « Formatting » for « Aa », folded', () => {
    renderComposer(everything())

    const aa = button('Formatting')
    expect(aa.getAttribute('aria-expanded')).toBe('false')
    expect(aa.getAttribute('data-testid')).toBe('composer-formatting-toggle')
  })

  it('unfolds the formats on « Aa »: emphasis, link, quote, code and code block', () => {
    renderComposer(everything())

    fireEvent.click(button('Formatting'))

    expect(button('Formatting').getAttribute('aria-expanded')).toBe('true')
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    for (const format of [
      'bold',
      'italic',
      'underline',
      'strike',
      'link',
      'quote',
      'code',
      'code_block'
    ])
      expect(within(toolbar).getByRole('button', { name: format })).toBeTruthy()
  })

  it('offers no bulleted or numbered list', () => {
    renderComposer(everything())

    fireEvent.click(button('Formatting'))

    expect(screen.queryByRole('button', { name: 'bullet_list' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'ordered_list' })).toBeNull()
  })

  it('folds the formats again on a second click', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    fireEvent.click(button('Formatting'))

    expect(button('Formatting').getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'bold' })).toBeNull()
  })

  it('unfolds them in the row under the text, right after « Aa » and before the smiley', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(isBefore(field(), toolbar)).toBe(true)
    expect(isBefore(button('Formatting'), toolbar)).toBe(true)
    expect(isBefore(toolbar, button('Emoji'))).toBe(true)
    expect(toolbar.contains(field())).toBe(false)
  })

  it('formats the selection from the unfolded tool, as before', () => {
    renderComposer(everything())
    typeInto('hello')
    document
      .getSelection()
      ?.setBaseAndExtent(
        field().firstChild ?? field(),
        0,
        field().firstChild ?? field(),
        5
      )
    fireEvent.click(button('Formatting'))

    fireEvent.click(button('bold'))

    expect(field().textContent).toBe('**hello**')
  })

  it('still formats from the keyboard while the formats are folded', () => {
    renderComposer(everything())
    typeInto('hello')
    document
      .getSelection()
      ?.setBaseAndExtent(
        field().firstChild ?? field(),
        0,
        field().firstChild ?? field(),
        5
      )

    fireEvent.keyDown(field(), { key: 'b', code: 'KeyB', ctrlKey: true })
    fireEvent.keyDown(field(), { key: 'b', code: 'KeyB', metaKey: true })

    expect(field().textContent).toBe('**hello**')
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
  })

  it('has no « Aa » when the app offers no formatting', () => {
    renderComposer({ ...everything(), formatting: undefined })

    expect(screen.queryByRole('button', { name: 'Formatting' })).toBeNull()
  })
})

describe('Composer, Scribe beside « + »', () => {
  it('has its own icon button, named « Scribe », with no word beside the icon', () => {
    renderComposer(everything())

    const toggle = button('Scribe')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.getAttribute('data-testid')).toBe('scribe-toggle')
    expect(toggle.textContent).toBe('')
    expect(toggle.querySelector('svg')).toBeTruthy()
  })

  it('unfolds its options on a click, folds them on the next', () => {
    renderComposer(everything())
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()

    fireEvent.click(button('Scribe'))
    expect(button('Scribe').getAttribute('aria-expanded')).toBe('true')
    const options = screen.getByRole('group', { name: 'Scribe options' })
    expect(within(options).getByRole('button', { name: 'correct-grammar' }))
    expect(within(options).getByRole('button', { name: 'translate' }))

    fireEvent.click(button('Scribe'))
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
  })

  it('unfolds the options in the row, right after its icon and before « Aa »', () => {
    renderComposer(everything())
    fireEvent.click(button('Scribe'))

    const options = screen.getByRole('group', { name: 'Scribe options' })
    expect(isBefore(field(), options)).toBe(true)
    expect(isBefore(button('Scribe'), options)).toBe(true)
    expect(isBefore(options, button('Formatting'))).toBe(true)
  })

  it('leaves its options to the text: they wait while the field is empty', () => {
    renderComposer(everything())
    fireEvent.click(button('Scribe'))

    expect(
      button('correct-grammar').hasAttribute('disabled') ||
        button('correct-grammar').getAttribute('aria-disabled') === 'true'
    ).toBe(true)
  })

  it('rewrites the text with the answer of a picked option', async () => {
    const onPick = jest.fn(() => Promise.resolve('Hello'))
    renderComposer({ ...everything(), scribe: { ...scribe, onPick } })
    typeInto('helo')
    fireEvent.click(button('Scribe'))

    fireEvent.click(button('correct-grammar'))
    await act(() => Promise.resolve())

    expect(onPick).toHaveBeenCalledWith('correct-grammar', 'helo')
    expect(field().textContent).toBe('Hello')
  })

  it('is no longer among the formats', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(within(toolbar).queryByRole('button', { name: 'Scribe' })).toBeNull()
    expect(within(toolbar).queryByTestId('scribe-toggle')).toBeNull()
  })

  it('has no Scribe when the app offers none', () => {
    renderComposer({ ...everything(), scribe: undefined })

    expect(screen.queryByRole('button', { name: 'Scribe' })).toBeNull()
  })
})

describe('Composer, one of Scribe and the formats at a time', () => {
  it('folds the formats when Scribe unfolds', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    fireEvent.click(button('Scribe'))

    expect(screen.getByRole('group', { name: 'Scribe options' })).toBeTruthy()
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(button('Formatting').getAttribute('aria-expanded')).toBe('false')
  })

  it('folds Scribe when the formats unfold', () => {
    renderComposer(everything())
    fireEvent.click(button('Scribe'))

    fireEvent.click(button('Formatting'))

    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
    expect(button('Scribe').getAttribute('aria-expanded')).toBe('false')
  })
})

describe('Composer, its row of tools under the text', () => {
  it('holds « + », Scribe, « Aa », the smiley and the microphone, none of them over the text', () => {
    renderComposer(everything())

    const controls = ['Attach', 'Scribe', 'Formatting', 'Emoji', 'Record'].map(
      button
    )
    // One common row, which does not hold the text field
    let common: HTMLElement | null = button('Attach')
    while (common && !controls.every(control => common?.contains(control)))
      common = common.parentElement
    expect(common).toBeTruthy()
    expect(common?.contains(field())).toBe(false)
    for (const control of controls)
      expect(isBefore(field(), control)).toBe(true)
  })

  it('orders them « + », Scribe, « Aa », smiley, then the microphone', () => {
    renderComposer(everything())

    const order = ['Attach', 'Scribe', 'Formatting', 'Emoji', 'Record'].map(
      button
    )
    order.reduce((previous, control) => {
      expect(isBefore(previous, control)).toBe(true)
      return control
    })
  })

  it('orders them « + », Scribe, « Aa », smiley, then Send once there is text', () => {
    renderComposer(everything())
    typeInto('hello')

    const order = ['Attach', 'Scribe', 'Formatting', 'Emoji', 'Send'].map(
      button
    )
    order.reduce((previous, control) => {
      expect(isBefore(previous, control)).toBe(true)
      return control
    })
  })

  it('still opens the picker of emojis and GIFs from the smiley', () => {
    renderComposer(everything())

    fireEvent.click(button('Emoji'))

    expect(screen.getByRole('textbox', { name: 'Search emoji' })).toBeTruthy()
  })

  it('still attaches a file from « + »', () => {
    const onAttach = jest.fn()
    renderComposer({ ...everything(), onAttach })
    const pick = jest.spyOn(HTMLInputElement.prototype, 'click')

    fireEvent.click(button('Attach'))

    expect(pick).toHaveBeenCalledTimes(1)
    pick.mockRestore()
  })

  it('does not change height when « Aa » or Scribe unfold: no row is added', () => {
    renderComposer(everything())
    const rowOf = (): HTMLElement | null => {
      let node: HTMLElement | null = button('Attach')
      while (node && !node.contains(button('Emoji'))) node = node.parentElement
      return node
    }
    const before = rowOf()
    const siblings = before?.parentElement?.children.length

    fireEvent.click(button('Formatting'))
    fireEvent.click(button('Scribe'))

    expect(rowOf()).toBe(before)
    expect(before?.parentElement?.children.length).toBe(siblings)
  })
})

// Need of 2026-11-14 (Clément, a screenshot, « tu as abusé sur la taille des
// icons »): 20 px icons in 28 px buttons were too big. The row draws 20 px
// icons in 28 px buttons (the icon and 4 px around it), « Aa » letters at
// 14 px, the divider of the formats at 16 px. Less air between the text and
// the row, without the row changing height when a tool unfolds.
const sizeOf = (control: HTMLElement): { width: number; height: number } => {
  const style = getComputedStyle(control)
  return { width: px(style.width), height: px(style.height) }
}
const glyphOf = (control: HTMLElement): { width: number; height: number } => {
  const svg = control.querySelector('svg')
  return {
    width: parseFloat(svg?.getAttribute('width') ?? '0'),
    height: parseFloat(svg?.getAttribute('height') ?? '0')
  }
}
const FORMATS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'link',
  'quote',
  'code',
  'code_block'
]

describe('Composer, the size of the icons of its row', () => {
  it('draws « + », the smiley and the microphone as 20 px icons in 32 px buttons', () => {
    renderComposer(everything())

    for (const name of ['Attach', 'Emoji', 'Record']) {
      expect(glyphOf(button(name))).toEqual({ width: 20, height: 20 })
      expect(sizeOf(button(name))).toEqual({ width: 32, height: 32 })
    }
  })

  // Optical size (Clément, 2026-11-14): the sparkle fills its box, the other
  // glyphs do not, so it looks bigger; it is 19 px, its button stays 32 px.
  it('draws Scribe as a 19 px icon in a 32 px button', () => {
    renderComposer(everything())

    expect(glyphOf(button('Scribe'))).toEqual({ width: 19, height: 19 })
    expect(sizeOf(button('Scribe'))).toEqual({ width: 32, height: 32 })
  })

  // Optical size (Clément, 2026-11-16): the Send glyph fills its viewBox, so
  // at 20 px its ink (19.5 px) beats Smiley and Attach (17 px); at 18 px it
  // matches them. Its button stays 32 px.
  it('draws Send as an 18 px icon in a 32 px button', () => {
    renderComposer(everything())
    typeInto('hello')

    expect(glyphOf(button('Send'))).toEqual({ width: 18, height: 18 })
    expect(sizeOf(button('Send'))).toEqual({ width: 32, height: 32 })
  })

  it('draws « Aa » in a 32 px button, its letters at 16 px', () => {
    renderComposer(everything())

    expect(sizeOf(button('Formatting'))).toEqual({ width: 32, height: 32 })
    const letters = within(button('Formatting')).getByText('Aa')
    expect(px(getComputedStyle(letters).fontSize)).toBe(16)
  })

  it('draws the unfolded formats as 20 px icons in 32 px buttons', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    for (const format of FORMATS) {
      const tool = within(toolbar).getByRole('button', { name: format })
      expect(glyphOf(tool)).toEqual({ width: 20, height: 20 })
      expect(sizeOf(tool)).toEqual({ width: 32, height: 32 })
    }
  })

  it('draws every icon of the row and of the formats at 20 px, Send alone at 18 px (its ink matches the others)', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    // empty: the microphone; once text is typed, Send takes its place
    const empty = ['Attach', 'Emoji', 'Record'].map(name =>
      glyphOf(button(name))
    )
    typeInto('hello')
    const sizes = [
      ...empty,
      glyphOf(button('Send')),
      ...FORMATS.map(format =>
        glyphOf(within(toolbar).getByRole('button', { name: format }))
      )
    ]
    expect(new Set(sizes.map(size => JSON.stringify(size)))).toEqual(
      new Set([
        JSON.stringify({ width: 20, height: 20 }),
        JSON.stringify({ width: 18, height: 18 })
      ])
    )
    // Send is the only one off 20 px
    expect(sizes.filter(size => size.width === 18)).toHaveLength(1)
  })

  it('draws the divider of the unfolded formats 20 px high', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    const dividers = Array.from(
      toolbar.querySelectorAll<HTMLElement>('[aria-hidden]')
    ).filter(node => getComputedStyle(node).width === '1px')
    expect(dividers.length).toBeGreaterThan(0)
    for (const divider of dividers)
      expect(px(getComputedStyle(divider).height)).toBe(20)
  })

  it('keeps the options of Scribe at their own 24 px height', () => {
    renderComposer(everything())
    fireEvent.click(button('Scribe'))

    const options = screen.getByRole('group', { name: 'Scribe options' })
    expect(
      px(
        getComputedStyle(
          within(options).getByRole('button', { name: 'translate' })
        ).height
      )
    ).toBe(24)
  })
})

describe('Composer, the air between the text and its row', () => {
  // jsdom keeps `calc(0.25 * var(--twake-spacing))` as written: the spacing
  // unit of the theme is 8 px
  const length = (value: string): number => {
    const spacing = /^calc\(([\d.]+) \* var\(--twake-spacing\)\)$/.exec(value)
    return spacing ? parseFloat(spacing[1] ?? '0') * 8 : px(value)
  }
  const paddingBottom = (node: HTMLElement): number => {
    const style = getComputedStyle(node)
    // « top right bottom left » when only the shorthand is resolved
    const shorthand = style.padding.split(' ')
    return length(style.paddingBottom || (shorthand[2] ?? shorthand[0] ?? '0'))
  }
  const gapUnderText = (): number =>
    paddingBottom(field()) +
    length(getComputedStyle(screen.getByTestId('composer-bar')).paddingTop)

  it('is 8 px between the last line of text and the tools: 4 px less than the 12 px it was', () => {
    renderComposer(everything())

    expect(gapUnderText()).toBe(8)
  })

  it('does not change with a tool unfolded: the row keeps its height', () => {
    renderComposer(everything())
    const bar = screen.getByTestId('composer-bar')
    const before = getComputedStyle(bar).height

    fireEvent.click(button('Formatting'))
    fireEvent.click(button('Scribe'))

    expect(gapUnderText()).toBe(8)
    expect(getComputedStyle(bar).height).toBe(before)
  })
})

describe('Composer, what is above the text', () => {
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

    const context = screen.getByTestId('composer-context')
    expect(isBefore(context, field())).toBe(true)
    expect(isBefore(context, button('Attach'))).toBe(true)
    fireEvent.click(button('Cancel the reply'))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('keeps the tiles of the files above the text, and the row of tools under it', () => {
    renderComposer({ ...everything(), attachments })

    const tiles = screen.getByTestId('composer-attachments')
    expect(isBefore(tiles, field())).toBe(true)
    expect(isBefore(field(), button('Attach'))).toBe(true)
  })

  it('keeps a reply and a file together above the text', () => {
    renderComposer({
      ...everything(),
      attachments,
      context: {
        title: 'Reply to Ada',
        text: 'Hi',
        cancelLabel: 'Cancel the reply',
        onCancel: () => undefined
      }
    })

    expect(isBefore(screen.getByTestId('composer-context'), field())).toBe(true)
    expect(isBefore(screen.getByTestId('composer-attachments'), field())).toBe(
      true
    )
  })
})

describe('Composer, on a phone', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  it('draws no bar of formats above the text', () => {
    renderComposer(everything())

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
  })

  it('keeps the microphone while empty and Send from the first character', () => {
    renderComposer(everything())
    expect(button('Record')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()

    typeInto('hi')

    expect(button('Send')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('opens the options of Scribe from its icon', () => {
    renderComposer(everything())

    fireEvent.click(button('Scribe'))

    expect(screen.getByRole('group', { name: 'Scribe options' })).toBeTruthy()
  })

  it('lets the row scroll sideways when it is too narrow, instead of wrapping or growing', () => {
    renderComposer(everything())

    let row: HTMLElement | null = button('Attach')
    while (row && !row.contains(button('Emoji'))) row = row.parentElement
    expect(row).toBeTruthy()
    expect(['auto', 'scroll']).toContain(
      getComputedStyle(row as Element).overflowX
    )
    expect(getComputedStyle(row as Element).flexWrap).not.toBe('wrap')
  })

  it('keeps Send and the microphone out of the scrolling part: only the tools scroll', () => {
    renderComposer(everything())
    const scroller = scrollingAncestor(button('Attach'))
    expect(scroller).toBeTruthy()
    for (const tool of ['Scribe', 'Formatting', 'Emoji'])
      expect(scroller?.contains(button(tool))).toBe(true)
    expect(scrollingAncestor(button('Record'))).toBeNull()
    expect(scroller?.contains(button('Record'))).toBe(false)

    typeInto('hello')

    expect(scrollingAncestor(button('Send'))).toBeNull()
    expect(scroller?.contains(button('Send'))).toBe(false)
  })

  it('keeps Send out of the scrolling part while Scribe is unfolded', () => {
    renderComposer(everything())
    typeInto('hello')
    fireEvent.click(button('Scribe'))

    expect(scrollingAncestor(button('Send'))).toBeNull()
    expect(
      scrollingAncestor(screen.getByRole('group', { name: 'Scribe options' }))
    ).toBe(scrollingAncestor(button('Attach')))
  })
})

// First non-empty value: jsdom gives '' where the shorthand holds the number.
const firstSet = (...values: (string | undefined)[]): string =>
  values.find(Boolean) ?? ''

describe('Composer, the text field of the compact layout', () => {
  it('has 10 px above the text, 6 below, and is 36 px high at least', () => {
    renderComposer(everything())
    const style = getComputedStyle(field())
    const [top, , bottom] = style.padding.split(' ')

    expect(style.paddingTop || top).toBe('10px')
    expect(firstSet(style.paddingBottom, bottom, top)).toBe('6px')
    expect(style.minHeight).toBe('36px')
  })
})
