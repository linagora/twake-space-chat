/** @jest-environment jsdom */
// The composer on a phone (below 769 px), `new` layout, as the designer's
// Figma « mobile modern composer » draws it (Clément, 2026-12-09): idle and
// empty it is one row, « + », the field, the microphone; focused, or holding a
// text, a file or a reply, it is the full composer (text on top, the row of
// tools under it). From 769 px up, nothing changes.
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { DensityProvider } from '@/ds/Density/Density'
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
  options: [{ name: 'correct-grammar' }],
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
  emoji,
  scheduled: { label: 'Scheduled messages', onClick: () => undefined }
})

/** The two text colours of the theme, as the browser computes them. */
function Probes(): ReactElement {
  const theme = useTheme()
  // The theme draws its colours with CSS variables: compare what it names
  const { palette } = theme.vars
  return (
    <>
      <i data-testid="primary" style={{ color: palette.text.primary }} />
      <i data-testid="secondary" style={{ color: palette.text.secondary }} />
      <i data-testid="main" style={{ color: palette.primary.main }} />
    </>
  )
}

const renderComposer = (
  props: Partial<ComposerProps> = {},
  compact = false
): void => {
  renderWithTheme(
    <DensityProvider compact={compact}>
      <Probes />
      <Composer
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

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name })
const hasButton = (name: string): boolean =>
  screen.queryByRole('button', { name }) !== null
const colourOf = (node: Element): string => getComputedStyle(node).color

const TOOLS = ['Scribe', 'Formatting', 'Emoji', 'Scheduled messages']

const expectCollapsed = (): void => {
  expect(hasButton('Attach')).toBe(true)
  expect(field()).toBeTruthy()
  expect(hasButton('Record')).toBe(true)
  for (const name of TOOLS) expect(hasButton(name)).toBe(false)
}

/** `trailing`: the microphone while there is nothing to send, else Send. */
const expectExpanded = (trailing = 'Record'): void => {
  for (const name of ['Attach', 'Scribe', 'Formatting', 'Emoji', trailing])
    expect(hasButton(name)).toBe(true)
}

const focusField = (): void => {
  act(() => {
    field().focus()
  })
}
const blurField = (): void => {
  act(() => {
    field().blur()
  })
}
const typeInto = (value: string): void => {
  focusField()
  const input = field()
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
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

describe('Composer on a phone', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  describe('collapsed', () => {
    it('is one row: « + », the field and the microphone, no other tool', () => {
      renderComposer()

      expectCollapsed()
    })

    it('is one row when the app passes no reply or edit (context null), idle and after focus then blur', async () => {
      renderComposer({ context: null })

      expectCollapsed()

      focusField()
      await waitFor(expectExpanded)
      blurField()

      await waitFor(expectCollapsed)
    })

    it('shows the placeholder « Message » in its field', () => {
      renderComposer()

      expect(field().getAttribute('aria-label')).toBe('Message')
    })
  })

  describe('expanded', () => {
    it('shows the whole row of tools as soon as the field is focused', async () => {
      renderComposer()

      focusField()

      await waitFor(expectExpanded)
    })

    it('puts the field above the row of tools', async () => {
      renderComposer()

      focusField()

      await waitFor(() => {
        expect(
          field().compareDocumentPosition(button('Emoji')) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy()
      })
    })

    it('collapses again when the focus leaves an empty composer', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)

      blurField()

      await waitFor(expectCollapsed)
    })

    it('stays expanded while there is text, even without the focus', async () => {
      renderComposer()
      typeInto('hello')

      blurField()

      await act(() => Promise.resolve())
      expectExpanded('Send')
    })

    it('collapses once the text is erased and the focus is gone', async () => {
      renderComposer()
      typeInto('hello')
      typeInto('')
      blurField()

      await waitFor(expectCollapsed)
    })

    it('stays expanded while a file waits, without the focus', async () => {
      renderComposer({ attachments })

      await act(() => Promise.resolve())
      expectExpanded('Send')
    })

    it('stays expanded while it replies or edits, without the focus', async () => {
      renderComposer({
        context: {
          title: 'Replying to Pierre',
          text: 'Hi',
          cancelLabel: 'Cancel reply',
          onCancel: () => undefined
        }
      })

      await act(() => Promise.resolve())
      expectExpanded()
    })

    it('starts expanded when it opens on a draft', () => {
      renderComposer({ initialText: 'a draft' })

      expectExpanded('Send')
    })
  })

  describe('pressing a tool of the expanded row', () => {
    // On iOS a tapped button takes no focus: the field blurs with no
    // relatedTarget, and the click follows the blur.
    it('opens the emoji picker though the blur of the field comes first', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)
      const tool = button('Emoji')

      fireEvent.pointerDown(tool)
      fireEvent.mouseDown(tool)
      blurField()
      fireEvent.click(tool)

      expect(await screen.findByLabelText('Search emoji')).toBeTruthy()
    })

    it('unfolds the formats though the blur of the field comes first', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)
      const tool = button('Formatting')

      fireEvent.pointerDown(tool)
      blurField()
      fireEvent.click(tool)

      await waitFor(() => {
        expect(button('Formatting').getAttribute('aria-expanded')).toBe('true')
      })
    })
  })

  describe('icons', () => {
    it('are drawn with the primary text colour once expanded', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)

      const primary = colourOf(screen.getByTestId('primary'))
      expect(primary).not.toBe(colourOf(screen.getByTestId('secondary')))
      for (const name of ['Attach', 'Formatting', 'Emoji', 'Record'])
        expect(colourOf(button(name))).toBe(primary)
    })

    it('are drawn with the primary text colour while collapsed', () => {
      renderComposer()

      const primary = colourOf(screen.getByTestId('primary'))
      for (const name of ['Attach', 'Record'])
        expect(colourOf(button(name))).toBe(primary)
    })
  })

  describe('classic layout', () => {
    it('is not collapsed: its Scribe icon shows without the focus', () => {
      renderComposer({ layout: 'classic' })

      expect(hasButton('Scribe')).toBe(true)
    })
  })
})

/** The visual viewport of a phone: its height shrinks while the keyboard shows. */
const FULL = 800
const KEYBOARD = 400
function mockVisualViewport(): EventTarget & { height: number } {
  const viewport = Object.assign(new EventTarget(), { height: FULL })
  Object.defineProperty(window, 'visualViewport', {
    value: viewport,
    configurable: true
  })
  return viewport
}
const resizeTo = (
  viewport: EventTarget & { height: number },
  height: number
): void => {
  act(() => {
    viewport.height = height
    viewport.dispatchEvent(new Event('resize'))
  })
}
const elapse = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

/** A computed length in px: the theme draws its spacing as `calc(n * var(--twake-spacing))`. */
function px(value: string): number {
  if (!value) return 0
  const calc = /^calc\(([\d.]+) \* var\(--twake-spacing\)\)$/.exec(value)
  if (calc) return parseFloat(calc[1] ?? '0') * 8
  if (value === 'var(--twake-spacing)') return 8
  return parseFloat(value) || 0
}

/**
 * One side of a padding or a margin: jsdom leaves the longhand empty where the
 * theme wrote the shorthand (« 10px calc(…) 6px calc(…) »), so read that too.
 */
function edge(
  style: CSSStyleDeclaration,
  kind: 'padding' | 'margin',
  side: 'Top' | 'Right' | 'Bottom' | 'Left'
): number {
  const long = style[`${kind}${side}`]
  if (long) return px(long)
  const parts = style[kind].match(/(?:[^\s(]|\([^)]*\)[^\s]*)+/g) ?? []
  const [t = '0', r = t, b = t, l = r] = parts
  return px({ Top: t, Right: r, Bottom: b, Left: l }[side])
}
/** Offset of `node` from the edge of the field, by the paddings and margins above it. */
function inset(node: HTMLElement, side: 'Left' | 'Right'): number {
  const field = screen.getByTestId('composer-field')
  let total = 0
  for (let at = node.parentElement; at; at = at.parentElement) {
    const style = getComputedStyle(at)
    total += px(style[`padding${side}`]) + px(style[`margin${side}`])
    if (at === field) break
  }
  return total
}
function parentOf(node: HTMLElement): HTMLElement {
  if (!node.parentElement) throw new Error('no parent')
  return node.parentElement
}
/** The box of the text, a direct child of the field. */
function textBox(): HTMLElement {
  let at: HTMLElement = field()
  while (at.parentElement !== screen.getByTestId('composer-field'))
    at = parentOf(at)
  return at
}
/** Sum of `read` over the ancestors of `node`, up to the child of the field. */
function upToField(
  node: HTMLElement,
  read: (s: CSSStyleDeclaration) => number
): number {
  let total = 0
  for (
    let at: HTMLElement | null = node.parentElement;
    at;
    at = at.parentElement
  ) {
    if (at === screen.getByTestId('composer-field')) break
    total += read(getComputedStyle(at))
  }
  return total
}
/** Paddings and margins above and under the text, in the ancestors of the textbox. */
function aboveTheText(): { top: number; bottom: number } {
  const node = field()
  return {
    top: upToField(
      node,
      s => edge(s, 'padding', 'Top') + edge(s, 'margin', 'Top')
    ),
    bottom: upToField(
      node,
      s => edge(s, 'padding', 'Bottom') + edge(s, 'margin', 'Bottom')
    )
  }
}
/**
 * Everything between the right edge of the « + » button and the start of the
 * text: its margins and the ancestors' on the way out, the gap of the row,
 * then the margins and paddings of the ancestors of the textbox and its own.
 */
function spaceAfterPlus(): number {
  const plus = button('Attach')
  const text = field()
  const own = getComputedStyle(text)
  const row = getComputedStyle(screen.getByTestId('composer-field'))
  return (
    edge(getComputedStyle(plus), 'margin', 'Right') +
    upToField(
      plus,
      s => edge(s, 'padding', 'Right') + edge(s, 'margin', 'Right')
    ) +
    px(row.columnGap) +
    upToField(
      text,
      s => edge(s, 'padding', 'Left') + edge(s, 'margin', 'Left')
    ) +
    edge(own, 'padding', 'Left') +
    edge(own, 'margin', 'Left')
  )
}
const radiusOfField = (): string =>
  getComputedStyle(screen.getByTestId('composer-field')).borderRadius

describe('Composer on a phone, designer polish (2026-12-11)', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  describe.each([
    ['Comfortable', false],
    ['Compact', true]
  ])('collapsed, %s density', (_name, compact) => {
    it('centres the text of the placeholder on the axis of « + » and the microphone', () => {
      renderComposer({}, compact)

      // The placeholder takes the padding of the textbox itself: it must be even
      const own = getComputedStyle(field())
      expect(edge(own, 'padding', 'Top')).toBe(edge(own, 'padding', 'Bottom'))
      // Nothing above it may shift the line: every ancestor up to the field
      expect(aboveTheText().top).toBe(aboveTheText().bottom)
      expect(
        getComputedStyle(screen.getByTestId('composer-field')).alignItems
      ).toBe('center')
    })

    it('keeps 16 px of padding in all around the text, so the row keeps its height', () => {
      renderComposer({}, compact)

      const own = getComputedStyle(field())
      expect(edge(own, 'padding', 'Top') + edge(own, 'padding', 'Bottom')).toBe(
        16
      )
    })

    it('leaves exactly 8 px between the « + » button and the start of the text', () => {
      renderComposer({}, compact)

      // 6 px of the button + 2 px of its glyph: 16 px of visible space
      expect(spaceAfterPlus()).toBe(8)
    })
  })

  it('keeps the text field of the expanded composer at 10 px above, 6 below', async () => {
    renderComposer()
    focusField()
    await waitFor(expectExpanded)

    const own = getComputedStyle(field())
    expect(edge(own, 'padding', 'Top')).toBe(10)
    expect(edge(own, 'padding', 'Bottom')).toBe(6)
  })

  it('rounds the field as a 28 px pill when collapsed', () => {
    renderComposer()

    expect(radiusOfField()).toBe('28px')
  })

  it('rounds the field 22 px once expanded (Swann, 2026-12-11; updates D927)', async () => {
    renderComposer()
    focusField()
    await waitFor(expectExpanded)

    expect(radiusOfField()).toBe('22px')
  })

  // jsdom has no layout: this compares the paddings and margins from the
  // button up to the edge of the field, not its pixel position.
  it('keeps « + » and the microphone at the same inset from the edges once expanded', async () => {
    renderComposer()
    const before = {
      left: inset(button('Attach'), 'Left'),
      right: inset(button('Record'), 'Right')
    }

    focusField()
    await waitFor(expectExpanded)

    expect(inset(button('Attach'), 'Left')).toBe(before.left)
    expect(inset(button('Record'), 'Right')).toBe(before.right)
  })

  it('keeps the same outer padding around the composer in both states', async () => {
    renderComposer()
    const outer = (): string[] => {
      const style = getComputedStyle(screen.getByTestId('composer'))
      return [style.paddingLeft, style.paddingRight, style.paddingTop]
    }
    const before = outer()

    focusField()
    await waitFor(expectExpanded)

    expect(outer()).toEqual(before)
  })

  describe('keyboard first, then expansion', () => {
    let viewport: EventTarget & { height: number }
    beforeEach(() => {
      jest.useFakeTimers()
      viewport = mockVisualViewport()
    })
    afterEach(() => {
      jest.useRealTimers()
      Reflect.deleteProperty(window, 'visualViewport')
    })

    it('does not expand in the tick of the focus', () => {
      renderComposer()

      focusField()

      expectCollapsed()
    })

    it('expands once the keyboard is up (the visual viewport shrinks)', () => {
      renderComposer()
      focusField()

      resizeTo(viewport, KEYBOARD)

      expectExpanded()
    })

    it('expands after a short delay when the viewport never changes', () => {
      renderComposer()
      focusField()
      elapse(100)
      expectCollapsed()

      elapse(500)

      expectExpanded()
    })

    it('expands after a short delay when the browser has no visual viewport', () => {
      Reflect.deleteProperty(window, 'visualViewport')
      renderComposer()
      focusField()
      expectCollapsed()

      elapse(600)

      expectExpanded()
    })

    it('collapses and blurs when the keyboard is hidden by the back key, composer empty', () => {
      renderComposer()
      focusField()
      resizeTo(viewport, KEYBOARD)
      expectExpanded()

      resizeTo(viewport, FULL)

      expectCollapsed()
      expect(document.activeElement).not.toBe(field())
    })

    it('collapses and blurs on the back key even when the keyboard came up after the fallback delay', () => {
      renderComposer()
      focusField()
      elapse(600)
      expectExpanded()
      resizeTo(viewport, KEYBOARD)

      resizeTo(viewport, FULL)

      expectCollapsed()
      expect(document.activeElement).not.toBe(field())
    })

    it('stays expanded when the keyboard is hidden while there is text', () => {
      renderComposer()
      typeInto('hello')
      resizeTo(viewport, KEYBOARD)

      resizeTo(viewport, FULL)

      expectExpanded('Send')
    })
  })

  it('draws the Scribe icon with the primary colour once expanded', async () => {
    renderComposer()
    focusField()
    await waitFor(expectExpanded)

    expect(colourOf(button('Scribe'))).toBe(
      colourOf(screen.getByTestId('main'))
    )
  })
})

describe('Composer from 769 px up', () => {
  it('shows every tool without the focus', () => {
    renderComposer()

    expectExpanded()
    expect(screen.getByTestId('composer-bar')).toBeTruthy()
  })

  it('rounds its field as a 24 px card (Swann, 2026-12-11)', () => {
    renderComposer()

    expect(radiusOfField()).toBe('24px')
  })

  it('keeps the secondary text colour on its icons', () => {
    renderComposer()

    expect(colourOf(button('Emoji'))).toBe(
      colourOf(screen.getByTestId('secondary'))
    )
  })
})
