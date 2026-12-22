/** @jest-environment jsdom */
import { act, fireEvent, screen, within } from '@testing-library/react'

import { DensityProvider } from '@/ds/Density/Density'
import { px, resolvePx } from '@/test/cssPx'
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

const HINT = 'Write a message first'

const scribe = {
  label: 'Scribe',
  optionsLabel: 'Scribe options',
  options: [
    { name: 'correct-grammar' },
    { name: 'improve' },
    { name: 'tone' },
    { name: 'translate', options: [{ name: 'translate-french' }] },
    { name: 'summarize' }
  ],
  labelFor: (name: string) => name,
  iconFor: () => null,
  onPick: () => Promise.resolve(''),
  emptyHint: HINT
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
      layout="compact"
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
const pill = (): HTMLElement => screen.getByTestId('composer-field')
const formatsRow = (): HTMLElement =>
  screen.getByRole('toolbar', { name: 'Formatting' })
const scribeRow = (): HTMLElement =>
  screen.getByRole('group', { name: 'Scribe options' })

const inputLine = (): HTMLElement => {
  let node: HTMLElement | null = field().parentElement
  while (node && !node.contains(button('Emoji'))) node = node.parentElement
  if (!node) throw new Error('no input line')
  return node
}

const typeInto = (value: string): void => {
  field().focus()
  field().textContent = value
  const node = field().firstChild ?? field()
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field())
}

const isBefore = (a: Node, b: Node): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

const widthOf = (node: HTMLElement): number => px(getComputedStyle(node).width)
const heightOf = (node: HTMLElement): number =>
  px(getComputedStyle(node).height)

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

describe('Compact Composer, the one row', () => {
  it('draws « + » outside the field, then the field, then Scribe, « Aa » and the smiley inside it, then the microphone outside', () => {
    renderComposer(everything())

    expect(pill().contains(field())).toBe(true)
    expect(pill().contains(button('Attach'))).toBe(false)
    expect(pill().contains(button('Record'))).toBe(false)
    for (const name of ['Scribe', 'Formatting', 'Emoji'])
      expect(pill().contains(button(name))).toBe(true)

    const inOrder = [
      button('Attach'),
      field(),
      button('Scribe'),
      button('Formatting'),
      button('Emoji'),
      button('Record')
    ]
    inOrder.slice(1).forEach((node, at) => {
      expect(isBefore(inOrder[at] as Node, node)).toBe(true)
    })
  })

  it('has no bar of formats and no Scribe options until asked', () => {
    renderComposer(everything())

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
  })

  it('shows the microphone while empty, Send from the first character, never both', () => {
    renderComposer(everything())
    expect(button('Record')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()

    typeInto('hi')

    expect(button('Send')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
    expect(pill().contains(button('Send'))).toBe(false)
    expect(isBefore(field(), button('Send'))).toBe(true)
  })

  it('keeps the round button in place without a microphone: Send, disabled while empty', () => {
    renderComposer({ ...everything(), voice: undefined })

    const send = button('Send')
    expect(send.hasAttribute('disabled')).toBe(true)
    expect(pill().contains(send)).toBe(false)
    expect(isBefore(field(), send)).toBe(true)
    expect(widthOf(send)).toBe(46)

    typeInto('hi')

    expect(button('Send').hasAttribute('disabled')).toBe(false)
  })

  it('shows Send, ready to use, for a file waiting with an empty field', () => {
    renderComposer({ ...everything(), attachments })

    expect(button('Send').hasAttribute('disabled')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('sends the text with the Send button and with Enter', () => {
    const onSend = jest.fn()
    renderComposer({ ...everything(), onSend })
    typeInto('hello')

    fireEvent.click(button('Send'))
    expect(onSend).toHaveBeenLastCalledWith('hello', [])

    typeInto('again')
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true })
    expect(onSend).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSend).toHaveBeenLastCalledWith('again', [])
  })

  it('draws « + » and the microphone as 46 px round buttons, the tools of the field as 32 px ones', () => {
    renderComposer(everything())

    for (const name of ['Attach', 'Record']) {
      expect(widthOf(button(name))).toBe(46)
      expect(heightOf(button(name))).toBe(46)
    }
    for (const name of ['Scribe', 'Formatting', 'Emoji']) {
      expect(widthOf(button(name))).toBe(32)
      expect(heightOf(button(name))).toBe(32)
    }
    typeInto('hi')
    expect(widthOf(button('Send'))).toBe(46)
    expect(heightOf(button('Send'))).toBe(46)
  })

  it('draws the field with a 24 px radius and a border, in the one-row state too', () => {
    renderComposer(everything())

    const style = getComputedStyle(pill())
    expect(px(style.borderRadius)).toBe(24)
    expect(px(style.borderTopWidth)).toBe(1)
  })

  it.each([
    ['a row of formats is open', () => fireEvent.click(button('Formatting'))],
    ['Scribe options are open', () => fireEvent.click(button('Scribe'))]
  ])('keeps the field at 24 px while %s', (_, open) => {
    renderComposer(everything())
    typeInto('helo')
    open()

    expect(px(getComputedStyle(pill()).borderRadius)).toBe(24)
  })

  it('keeps the field at 24 px with a file attached', () => {
    renderComposer({ ...everything(), attachments })

    expect(px(getComputedStyle(pill()).borderRadius)).toBe(24)
  })

  it('keeps the field at 24 px with a reply shown', () => {
    renderComposer({
      ...everything(),
      context: {
        title: 'Reply to Ada',
        text: 'Hi',
        cancelLabel: 'Cancel the reply',
        onCancel: () => undefined
      }
    })

    expect(px(getComputedStyle(pill()).borderRadius)).toBe(24)
  })

  it('keeps the field at 24 px when the row closes', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))
    fireEvent.click(button('Formatting'))

    expect(px(getComputedStyle(pill()).borderRadius)).toBe(24)
  })

  it('picks a file at once from « + » alone', () => {
    const pick = jest.spyOn(HTMLInputElement.prototype, 'click')
    renderComposer(everything())

    fireEvent.click(button('Attach'))

    expect(pick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    pick.mockRestore()
  })

  it('opens the picker of emojis from the smiley', () => {
    renderComposer(everything())

    fireEvent.click(button('Emoji'))

    expect(screen.getByRole('textbox', { name: 'Search emoji' })).toBeTruthy()
  })

  it('shows no Scribe when the app offers none', () => {
    renderComposer({ ...everything(), scribe: undefined })

    expect(screen.queryByRole('button', { name: 'Scribe' })).toBeNull()
    expect(button('Formatting')).toBeTruthy()
  })
})

describe('Compact Composer, « Aa » and the formats row', () => {
  it('opens the formats in the field, over the input line, « Aa » shown as open', () => {
    renderComposer(everything())
    const toggle = button('Formatting')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(toggle)

    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(pill().contains(formatsRow())).toBe(true)
    expect(isBefore(formatsRow(), field())).toBe(true)
    expect(inputLine().contains(formatsRow())).toBe(false)
    expect(
      within(formatsRow()).getByRole('button', { name: 'bold' })
    ).toBeTruthy()
  })

  it('formats the selection from the row', () => {
    renderComposer(everything())
    typeInto('hello')
    const node = field().firstChild ?? field()
    document.getSelection()?.setBaseAndExtent(node, 0, node, 5)
    fireEvent.click(button('Formatting'))

    fireEvent.click(within(formatsRow()).getByRole('button', { name: 'bold' }))

    expect(field().textContent).toBe('**hello**')
  })

  it('closes with « Aa » again, and with Escape', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))
    fireEvent.click(button('Formatting'))
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()

    fireEvent.click(button('Formatting'))
    field().focus()
    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(button('Formatting').getAttribute('aria-expanded')).toBe('false')
  })
})

describe('Compact Composer, the Markdown preview eye', () => {
  const toHtml = (markdown: string): string | null =>
    markdown.includes('**')
      ? markdown.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      : null
  const eye = (): HTMLElement => screen.getByTestId('composer-preview-toggle')

  it('is not on the input line: it holds Scribe, « Aa » and the smiley only', () => {
    renderComposer({ ...everything(), toHtml })
    typeInto('Salut **ça va** ?')

    expect(screen.queryByTestId('composer-preview-toggle')).toBeNull()
    expect(
      within(inputLine())
        .getAllByRole('button')
        .map(tool => tool.getAttribute('aria-label'))
    ).toEqual(['Scribe', 'Formatting', 'Emoji'])
  })

  it('ends the formats row opened by « Aa », inside the field', () => {
    renderComposer({ ...everything(), toHtml })
    typeInto('Salut **ça va** ?')
    fireEvent.click(button('Formatting'))

    const last = within(formatsRow()).getAllByRole('button').at(-1)
    if (!last) throw new Error('no format in the row')
    expect(pill().contains(eye())).toBe(true)
    expect(isBefore(last, eye())).toBe(true)
    expect(isBefore(eye(), field())).toBe(true)
    expect(inputLine().contains(eye())).toBe(false)
    let shared: HTMLElement | null = last.parentElement
    while (shared && !shared.contains(eye())) shared = shared.parentElement
    expect(shared?.contains(field())).toBe(false)
  })

  it('shows the message as the bubble will, and goes back to the field', () => {
    renderComposer({ ...everything(), toHtml })
    typeInto('Salut **ça va** ?')
    fireEvent.click(button('Formatting'))

    fireEvent.click(eye())
    expect(eye().getAttribute('aria-pressed')).toBe('true')
    expect(
      within(screen.getByTestId('composer-preview')).getByText('ça va').tagName
    ).toBe('STRONG')

    fireEvent.click(eye())
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeTruthy()
  })
})

describe('Compact Composer, the Scribe row', () => {
  it('opens its options in the field, over the input line: correct, improve, tone, translate, summarize', () => {
    renderComposer(everything())
    typeInto('helo world')
    const toggle = button('Scribe')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(toggle)

    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(pill().contains(scribeRow())).toBe(true)
    expect(isBefore(scribeRow(), field())).toBe(true)
    expect(inputLine().contains(scribeRow())).toBe(false)
    const names = within(scribeRow())
      .getAllByRole('button')
      .map(option => option.textContent)
    expect(names).toEqual([
      'correct-grammar',
      'improve',
      'tone',
      'translate',
      'summarize'
    ])
  })

  it('replaces the text with its answer', async () => {
    const onPick = jest.fn<Promise<string | null>, [string, string]>(() =>
      Promise.resolve('Hello world\n')
    )
    renderComposer({ ...everything(), scribe: { ...scribe, onPick } })
    typeInto('helo world')
    fireEvent.click(button('Scribe'))

    fireEvent.click(button('correct-grammar'))

    expect(onPick).toHaveBeenCalledWith('correct-grammar', 'helo world')
    await act(() => Promise.resolve())
    expect(field().textContent).toBe('Hello world')
  })

  it('closes with the Scribe button again, and with Escape', () => {
    renderComposer(everything())
    typeInto('helo')
    fireEvent.click(button('Scribe'))
    fireEvent.click(button('Scribe'))
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()

    fireEvent.click(button('Scribe'))
    field().focus()
    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
    expect(button('Scribe').getAttribute('aria-expanded')).toBe('false')
  })

  it('tells to write first, leaves the row shut and asks nothing of the Scribe, when the field is empty', () => {
    const onPick = jest.fn<Promise<string | null>, [string, string]>(() =>
      Promise.resolve('')
    )
    renderComposer({ ...everything(), scribe: { ...scribe, onPick } })
    expect(button('Scribe').hasAttribute('disabled')).toBe(false)
    expect(button('Scribe').getAttribute('aria-disabled')).not.toBe('true')

    fireEvent.click(button('Scribe'))

    expect(screen.getByText(HINT)).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
    expect(button('Scribe').getAttribute('aria-expanded')).toBe('false')
    expect(onPick).not.toHaveBeenCalled()
  })

  it('lets the hint go after 3 seconds', () => {
    jest.useFakeTimers()
    try {
      renderComposer(everything())
      fireEvent.click(button('Scribe'))
      expect(screen.getByText(HINT)).toBeTruthy()

      act(() => {
        jest.advanceTimersByTime(2900)
      })
      expect(screen.getByText(HINT)).toBeTruthy()

      act(() => {
        jest.advanceTimersByTime(200)
      })
      expect(screen.queryByText(HINT)).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('turns the options off when the field is emptied with the row open', () => {
    renderComposer(everything())
    typeInto('helo')
    fireEvent.click(button('Scribe'))
    expect(button('correct-grammar').hasAttribute('disabled')).toBe(false)

    typeInto('')

    for (const name of ['correct-grammar', 'improve', 'tone', 'summarize'])
      expect(button(name).hasAttribute('disabled')).toBe(true)
  })

  it('shows no hint once there is text', () => {
    renderComposer(everything())
    typeInto('helo')

    fireEvent.click(button('Scribe'))

    expect(screen.queryByText(HINT)).toBeNull()
  })
})

describe('Compact Composer, one second row at a time', () => {
  it('closes the formats when the Scribe opens, and the Scribe when « Aa » opens', () => {
    renderComposer(everything())
    typeInto('helo')

    fireEvent.click(button('Formatting'))
    fireEvent.click(button('Scribe'))
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    expect(scribeRow()).toBeTruthy()
    expect(button('Formatting').getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(button('Formatting'))
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
    expect(formatsRow()).toBeTruthy()
    expect(button('Scribe').getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps Scribe, « Aa » and the smiley, in this order, on the input line whichever row is open', () => {
    renderComposer(everything())
    typeInto('helo')
    const inField = (): string[] =>
      within(inputLine())
        .getAllByRole('button')
        .map(tool => tool.getAttribute('aria-label') ?? tool.textContent)
    const closed = inField()
    expect(closed).toEqual(['Scribe', 'Formatting', 'Emoji'])

    fireEvent.click(button('Formatting'))
    expect(inField()).toEqual(closed)

    fireEvent.click(button('Scribe'))
    expect(inField()).toEqual(closed)
  })

  it('keeps « + » and the microphone or Send where they are while a row is open', () => {
    renderComposer(everything())
    fireEvent.click(button('Formatting'))

    expect(isBefore(button('Attach'), field())).toBe(true)
    expect(isBefore(field(), button('Record'))).toBe(true)
    expect(pill().contains(button('Attach'))).toBe(false)
  })
})

describe('Compact Composer, the features of today', () => {
  it('keeps the reply above the field, with its cancel button', () => {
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

  it('keeps the tiles of the files above the field', () => {
    renderComposer({ ...everything(), attachments })

    expect(isBefore(screen.getByTestId('composer-attachments'), field())).toBe(
      true
    )
  })
})

describe('Compact Composer, below 769 px', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    })
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  const controls = (): string[] =>
    screen.getAllByRole('button').map(b => b.getAttribute('aria-label') ?? '')

  it('is the Modern phone composer: the same controls as the Modern layout, idle', () => {
    renderComposer({ ...everything(), layout: 'new' })
    const modern = controls()
    document.body.replaceChildren()

    renderComposer(everything())

    expect(controls()).toEqual(modern)
    expect(modern).toEqual(['Attach', 'Record'])
  })

  it('is the Modern phone composer once focused: the row of tools under the field, not the pill', () => {
    renderComposer({ ...everything(), layout: 'new' })
    act(() => {
      field().focus()
    })
    const modern = controls()
    document.body.replaceChildren()

    renderComposer(everything())
    act(() => {
      field().focus()
    })

    expect(controls()).toEqual(modern)
  })
})

describe('Compact composer: round buttons as tall as the field (Clément, 2026-12-17)', () => {
  const size = (el: HTMLElement): [number, number] => {
    const style = getComputedStyle(el)
    return [px(style.width), px(style.height)]
  }
  const renderDense = (dense: boolean, props: Partial<ComposerProps>): void => {
    renderWithTheme(
      <DensityProvider compact={dense}>
        <Composer
          layout="compact"
          placeholder="Message"
          attachLabel="Attach"
          sendLabel="Send"
          onSend={() => undefined}
          {...everything()}
          {...props}
        />
      </DensityProvider>
    )
  }

  it.each([false, true])(
    'the field, « + » and the microphone are 46 px (dense: %s)',
    dense => {
      renderDense(dense, {})
      expect(px(getComputedStyle(pill()).minHeight)).toBe(46)
      expect(size(screen.getByTestId('composer-attach'))).toEqual([46, 46])
      expect(size(screen.getByTestId('composer-voice'))).toEqual([46, 46])
    }
  )

  it.each([false, true])(
    'Send, once there is text, is 46 px (dense: %s)',
    dense => {
      renderDense(dense, {})
      act(() => {
        typeInto('Hello')
      })
      expect(size(screen.getByTestId('composer-send'))).toEqual([46, 46])
    }
  )
})

describe('Compact Composer, motion (design feedback, 2026-12-18)', () => {
  it('never transitions the radius of the field', () => {
    renderComposer(everything())

    expect(getComputedStyle(pill()).transition).not.toContain('border-radius')
    fireEvent.click(button('Formatting'))
    expect(getComputedStyle(pill()).transition).not.toContain('border-radius')
  })

  it('animates the height of the field with a CSS transition', () => {
    renderComposer(everything())

    expect(getComputedStyle(pill()).transition).toContain('height')
  })

  it('shows the scribe button as open with the same background and colour as « Aa »', () => {
    renderComposer(everything())
    typeInto('helo')
    fireEvent.click(button('Scribe'))
    const scribeLook = getComputedStyle(button('Scribe'))
    fireEvent.click(button('Formatting'))
    const aaLook = getComputedStyle(button('Formatting'))
    fireEvent.click(button('Scribe'))
    const scribeOpen = getComputedStyle(button('Scribe'))

    expect(scribeLook.backgroundColor).not.toBe('')
    expect(scribeOpen.backgroundColor).toBe(aaLook.backgroundColor)
    expect(scribeOpen.color).toBe(aaLook.color)
    expect(scribeOpen.backgroundColor).toContain('0.12')
  })
})

describe('Compact Composer, the height of the field follows its content', () => {
  let content = 0
  const observers: (() => void)[] = []
  const original = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetHeight'
  )
  const hadObserver = 'ResizeObserver' in globalThis

  beforeEach(() => {
    content = 0
    observers.length = 0
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get: () => content
    })
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: class {
        constructor(callback: () => void) {
          observers.push(callback)
        }
        observe = (): void => undefined
        disconnect = (): void => undefined
      }
    })
  })

  afterEach(() => {
    if (original)
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original)
    if (!hadObserver) Reflect.deleteProperty(globalThis, 'ResizeObserver')
  })

  const resize = (height: number): void => {
    content = height
    act(() => {
      observers.forEach(callback => {
        callback()
      })
    })
  }

  it('is at least 46 px when the content is smaller', () => {
    content = 30
    renderComposer(everything())

    expect(pill().style.height || getComputedStyle(pill()).height).toBe('46px')
  })

  it('is the content plus its two borders when the content is taller', () => {
    content = 85
    renderComposer(everything())

    expect(getComputedStyle(pill()).height).toBe('87px')
  })

  it('is exactly 46 px at the content that fits (44 px) and 47 px one pixel above', () => {
    content = 44
    renderComposer(everything())
    expect(getComputedStyle(pill()).height).toBe('46px')

    resize(45)
    expect(getComputedStyle(pill()).height).toBe('47px')
  })

  it('follows a later resize of its content, taller then smaller', () => {
    content = 60
    renderComposer(everything())
    expect(getComputedStyle(pill()).height).toBe('62px')

    resize(120)
    expect(getComputedStyle(pill()).height).toBe('122px')

    resize(20)
    expect(getComputedStyle(pill()).height).toBe('46px')
  })
})

describe('Compact Composer, the tool row keeps its size from one tool to the next', () => {
  const TOOL = 32
  const PADDING = 4 * 2
  const BORDER = 1

  const rowOf = (inside: HTMLElement): HTMLElement => {
    if (!inside.parentElement) throw new Error('no row')
    return inside.parentElement
  }

  const openRow = (tool: 'formats' | 'scribe' | 'hint'): HTMLElement => {
    renderComposer(everything())
    if (tool === 'formats') {
      fireEvent.click(button('Formatting'))
      return rowOf(formatsRow())
    }
    if (tool === 'scribe') {
      typeInto('helo')
      fireEvent.click(button('Scribe'))
      return rowOf(scribeRow())
    }
    fireEvent.click(button('Scribe'))
    return rowOf(screen.getByRole('status'))
  }

  const outerHeight = (row: HTMLElement): number => {
    const style = getComputedStyle(row)
    const own = Math.max(
      resolvePx(row, style.height || '0px'),
      resolvePx(row, style.minHeight || '0px')
    )
    if (style.boxSizing === 'border-box') return own
    return (
      own +
      resolvePx(row, style.paddingTop || '0px') +
      resolvePx(row, style.paddingBottom || '0px') +
      resolvePx(row, style.borderBottomWidth || '0px')
    )
  }

  for (const tool of ['formats', 'scribe', 'hint'] as const)
    it(`is 41 px (32 of tools, 4 above and below, 1 of border) with ${tool}, whatever its content`, () => {
      const row = openRow(tool)

      expect(outerHeight(row)).toBe(TOOL + PADDING + BORDER)
    })
})
