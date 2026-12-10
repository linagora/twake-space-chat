/** @jest-environment jsdom */
// Clément, 2026-11-23: the time of a bubble (with « edited », the pin and the
// ticks) always sits on its own line under the text, on the right, even for
// a one-word message; it never shares the last line of the text.
import { screen } from '@testing-library/react'

import { useTheme } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice"
      content="ok"
      time="10:31"
      isFirstOfGroup
      {...props}
    />
  )
}

/** The closest box that holds both elements. */
function commonBox(a: Element, b: Element): HTMLElement {
  let box: HTMLElement | null = a.parentElement
  while (box && !box.contains(b)) box = box.parentElement
  if (!box) throw new Error('no common box')
  return box
}

/**
 * Whether the children of a box are laid out on one line, side by side,
 * when there is room: a flex row (wrapping or not), a grid of columns, or
 * inline boxes in a block.
 */
function putsChildrenSideBySide(
  box: HTMLElement,
  a: Element,
  b: Element
): boolean {
  const style = getComputedStyle(box)
  if (style.display.includes('flex'))
    return !style.flexDirection.startsWith('column')
  if (style.display.includes('grid'))
    return (
      style.gridTemplateColumns !== '' && style.gridTemplateColumns !== 'none'
    )
  // A block: its two children share a line only when both flow inline
  const childOf = (node: Element): Element => {
    let child = node
    while (child.parentElement !== box) child = child.parentElement as Element
    return child
  }
  const inline = (node: Element): boolean =>
    getComputedStyle(node).display.startsWith('inline')
  return inline(childOf(a)) && inline(childOf(b))
}

/** Pushed to the right of its line: by an auto margin, its own alignment or its box's. */
function isOnTheRight(time: HTMLElement, upTo: HTMLElement): boolean {
  for (
    let node: HTMLElement | null = time;
    node && node !== upTo;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node)
    if (style.marginLeft === 'auto' || style.marginInlineStart === 'auto')
      return true
    if (['flex-end', 'end', 'right'].includes(style.alignSelf)) return true
    if (['flex-end', 'end', 'right'].includes(style.justifySelf)) return true
    const parent = node.parentElement
    if (parent) {
      const around = getComputedStyle(parent)
      if (['flex-end', 'end', 'right'].includes(around.justifyContent))
        return true
      if (['right', 'end'].includes(around.textAlign)) return true
      if (
        around.flexDirection.startsWith('column') &&
        ['flex-end', 'end'].includes(around.alignItems)
      )
        return true
    }
  }
  return false
}

const meta = (): HTMLElement => screen.getByText('10:31')

describe('MessageBubble, the time on its own line', () => {
  it('puts the time of a one-word message under the text, not beside it', () => {
    renderBubble({ content: 'ok' })
    const text = screen.getByText('ok')
    const time = meta()

    // The time comes after the text
    expect(
      text.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    // And no box lays the two side by side
    const box = commonBox(text, time)
    expect(putsChildrenSideBySide(box, text, time)).toBe(false)
  })

  it('keeps the time on the right of its line', () => {
    renderBubble({ content: 'ok' })
    const text = screen.getByText('ok')
    const time = meta()
    expect(isOnTheRight(time, commonBox(text, time))).toBe(true)
  })

  it('keeps « edited », the pin and the ticks with the time, on that line under the text', () => {
    renderBubble({
      content: 'ok',
      editedLabel: 'edited',
      isPinned: true,
      pinnedLabel: 'Pinned',
      status: <span>✓</span>
    })
    const text = screen.getByText('ok')
    const edited = screen.getByText('edited')
    const pin = screen.getByRole('img', { name: 'Pinned' })
    const tick = screen.getByText('✓')
    for (const part of [edited, pin, tick])
      expect(putsChildrenSideBySide(commonBox(text, part), text, part)).toBe(
        false
      )
    // Together, apart from the text
    const line = commonBox(edited, tick)
    expect(line.contains(pin)).toBe(true)
    expect(line.textContent).toContain('10:31')
    expect(line.contains(text)).toBe(false)
  })

  // The bottom row, set apart from what is above it, is for the time under an
  // image or a poll only
  it('puts the time of a text alone right under it, with no space added between', () => {
    renderBubble({ content: 'ok' })
    const text = screen.getByText('ok')
    const box = commonBox(text, meta())

    for (let node = meta(); node !== box; node = node.parentElement ?? box)
      expect(['', '0', '0px']).toContain(getComputedStyle(node).marginTop)
  })

  it('puts the time of a long message under it too', () => {
    const long = 'a message long enough to fill a line '.repeat(4).trim()
    renderBubble({ content: long })
    const text = screen.getByText(long)
    const time = meta()
    expect(putsChildrenSideBySide(commonBox(text, time), text, time)).toBe(
      false
    )
  })
})

// Clément, 2026-11-23: the time is paler than the text (« Paler than the
// text »). A browser audit measured the time at the colour of the text: the
// paler colour never reached it.
describe('MessageBubble, the time paler than the text', () => {
  it('draws the time in the disabled text colour of the theme, not the colour of the message text', () => {
    let disabled = ''
    const ReadTheme = (): null => {
      disabled = useTheme().vars.palette.text.disabled
      return null
    }
    renderWithTheme(
      <>
        <ReadTheme />
        <MessageBubble
          isOwn={false}
          author="Alice"
          content="ok"
          time="10:31"
          isFirstOfGroup
        />
      </>
    )
    const time = getComputedStyle(meta()).color
    const text = getComputedStyle(screen.getByText('ok')).color
    expect(disabled).not.toBe('')
    expect(time).toBe(disabled)
    expect(time).not.toBe(text)
  })
})
