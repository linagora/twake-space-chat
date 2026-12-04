/** @jest-environment jsdom */
// « All on the left » is a flat row (Clément, 2026-12-04): as the modern
// layout of Slack and Element, every message is a row over the whole width, no
// bubble (paper, shadow, tail, light blue), the avatar at the top of the first
// message of a group with a header line (name left, time right), the rest
// under it from one left edge. `isAllLeft` false changes nothing.
//
// Hooks the implementation owes this spec: `data-flat="true"` on the row (the
// element of `data-message`), `data-testid="message-header"` on the header
// line of the first message of a group, and `data-testid="message-time"` on
// the time of a message that has no header. jsdom lays nothing out: the spec
// reads styles, the order of the DOM and the rules of the page.
import { screen, within } from '@testing-library/react'

import { reachesWith, HOVER, styleRules } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const render = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      isAllLeft
      author="Alice Martin"
      content="hello flat"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
      {...props}
    />
  )
}

const row = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('[data-message]')
  if (!found) throw new Error('no row')
  return found
}
const header = (): HTMLElement => screen.getByTestId('message-header')
/** The avatar: the round button the pointer alone reaches. */
const avatar = (): HTMLElement | undefined =>
  screen
    .queryAllByTestId('message-author')
    .find(button => button.getAttribute('aria-hidden') === 'true')
const follows = (a: Node, b: Node): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
const ancestors = (from: HTMLElement): HTMLElement[] => {
  const list: HTMLElement[] = []
  for (let n: HTMLElement | null = from; n; n = n.parentElement) list.push(n)
  return list.slice(0, list.indexOf(row()) + 1)
}

describe('MessageBubble flat rows (All on the left)', () => {
  it('is a flat row, which the default layout is not', () => {
    render()
    expect(row().getAttribute('data-flat')).toBe('true')
  })

  it('leaves the default layout as it was: bubble, tail, no header, no flat row', () => {
    render({ isAllLeft: false })
    expect(row().hasAttribute('data-flat')).toBe(false)
    expect(screen.getByTestId('message-bubble')).toBeTruthy()
    expect(screen.getByTestId('bubble-tail')).toBeTruthy()
    expect(screen.queryByTestId('message-header')).toBeNull()
  })

  it('draws no bubble: no tail, no shadow, no paper', () => {
    render()
    expect(screen.queryByTestId('bubble-tail')).toBeNull()
    const bubble = screen.queryByTestId('message-bubble')
    if (bubble) {
      const style = getComputedStyle(bubble)
      expect(style.boxShadow === '' || style.boxShadow === 'none').toBe(true)
      expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(
        style.backgroundColor
      )
    }
  })

  it('shows an own message with no light blue either', () => {
    render({ isOwn: true })
    expect(screen.queryByTestId('bubble-tail')).toBeNull()
    for (const node of ancestors(screen.getByText('hello flat'))) {
      expect(getComputedStyle(node).backgroundColor).not.toMatch(/color-mix/)
    }
    const bubble = screen.queryByTestId('message-bubble')
    if (bubble)
      expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(
        getComputedStyle(bubble).backgroundColor
      )
  })

  it('takes the whole width: no cap of 75 % or 520 px', () => {
    render({ content: 'a long text '.repeat(40) })
    for (const node of ancestors(screen.getByText(/a long text/))) {
      const { maxWidth } = getComputedStyle(node)
      expect(maxWidth).not.toMatch(/75%|520px/)
    }
    for (const node of ancestors(screen.getByTestId('message-hover'))) {
      expect(getComputedStyle(node).maxWidth).not.toMatch(/75%|520px/)
    }
  })

  describe('first message of a group', () => {
    it('has its avatar at the top, before the text, even when it is not the last', () => {
      render({ isLastOfGroup: false })
      const picture = avatar()
      if (!picture) throw new Error('no avatar')
      expect(follows(picture, screen.getByText('hello flat'))).toBe(true)
      for (const node of ancestors(picture)) {
        const style = getComputedStyle(node)
        expect(style.alignSelf).not.toBe('flex-end')
        expect(style.alignItems).not.toBe('flex-end')
      }
    })

    it('has one header line: the name on the left, the time on the right', () => {
      render({ time: '10:31' })
      const line = within(header())
      const name = line.getByText('Alice Martin')
      const time = line.getByText(/10:31/)
      expect(follows(name, time)).toBe(true)
      expect(follows(header(), screen.getByText('hello flat'))).toBe(true)
    })

    it('carries the pin, « edited » and the status in the header, with the time', () => {
      render({
        isPinned: true,
        pinnedLabel: 'Pinned',
        editedLabel: 'edited',
        status: <span data-testid="tick">ticks</span>
      })
      const line = within(header())
      expect(line.getByTestId('message-pin-mark')).toBeTruthy()
      expect(line.getByText('edited')).toBeTruthy()
      expect(line.getByTestId('tick')).toBeTruthy()
    })

    it('shows the name of an own message', () => {
      render({ isOwn: true, author: 'Me Myself' })
      expect(within(header()).getByText('Me Myself')).toBeTruthy()
    })

    it('shows the name in a direct room too, where the bubbles hide it', () => {
      render({ isHideAuthor: true })
      expect(within(header()).getByText('Alice Martin')).toBeTruthy()
    })
  })

  describe('following message of a group', () => {
    it('has no avatar, no name and no header', () => {
      render({ isFirstOfGroup: false, isLastOfGroup: true })
      expect(avatar()).toBeUndefined()
      expect(screen.queryByTestId('message-header')).toBeNull()
      expect(screen.queryByText('Alice Martin')).toBeNull()
    })

    it('has its time on the right of the row', () => {
      render({ isFirstOfGroup: false, time: '10:32' })
      const time = within(row()).getByTestId('message-time')
      expect(time.textContent).toContain('10:32')
      expect(follows(screen.getByText('hello flat'), time)).toBe(true)
    })
  })

  it('puts text, attachment, reactions and footer under the header, in that order', () => {
    render({
      children: <div data-testid="attachment">file</div>,
      reactions: <div data-testid="reactions">+1</div>,
      footer: <div data-testid="footer">seen</div>
    })
    const order = [
      header(),
      screen.getByText('hello flat'),
      screen.getByTestId('attachment'),
      screen.getByTestId('reactions'),
      screen.getByTestId('footer')
    ]
    order.slice(1).forEach((node, i) => {
      const before = order[i]
      if (!before) throw new Error('no node')
      expect(follows(before, node)).toBe(true)
    })
  })

  it('lets the reactions sit under the content, no negative overlap', () => {
    render({ reactions: <div data-testid="reactions">+1</div> })
    for (const node of ancestors(screen.getByTestId('reactions'))) {
      const style = getComputedStyle(node)
      for (const side of ['marginTop', 'marginBottom', 'marginLeft'] as const)
        expect(parseFloat(style[side]) || 0).toBeGreaterThanOrEqual(0)
      expect(style.transform).not.toMatch(/translate/)
    }
  })

  it('tints the whole row on hover', () => {
    render()
    const tint = styleRules().filter(
      rule =>
        reachesWith(rule, HOVER, row()) &&
        /background(-color)?\s*:\s*[^;}]*\S/.test(rule.cssText)
    )
    expect(tint.length).toBeGreaterThan(0)
  })

  it('shows the toolbar at the top right of the row', () => {
    render({ toolbar: <button type="button">More</button> })
    const slot = screen
      .getByRole('button', { name: 'More', hidden: true })
      .closest<HTMLElement>('[data-message-toolbar]')
    if (!slot) throw new Error('no toolbar')
    const placed = ancestors(slot).find(
      node => getComputedStyle(node).position === 'absolute'
    )
    if (!placed) throw new Error('toolbar is not placed')
    const style = getComputedStyle(placed)
    expect(style.top).toMatch(/^-?\d/)
    expect(style.bottom).not.toMatch(/^-?\d/)
    expect(style.right).toMatch(/^-?\d/)
  })

  it('keeps a jumbo emoji, with no bubble', () => {
    render({ jumboEmoji: true, content: '🎉' })
    expect(screen.getByText('🎉')).toBeTruthy()
    expect(screen.queryByTestId('bubble-tail')).toBeNull()
    expect(row().getAttribute('data-flat')).toBe('true')
  })
})
