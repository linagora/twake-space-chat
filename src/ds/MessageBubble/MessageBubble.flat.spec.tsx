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

import { declared, reachesWith, HOVER, styleRules } from '@/test/cssRules'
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
const matches = (node: HTMLElement, selector: string): boolean => {
  try {
    return node.matches(selector)
  } catch {
    return false
  }
}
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

    it('has one header line: the name, then the time right after it', () => {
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

    it('has its bare time in the avatar column, before the text', () => {
      render({ isFirstOfGroup: false, time: '10:32', content: 'hello flat' })
      const time = within(row()).getByTestId('message-time')
      expect(time.textContent).toBe('10:32')
      // The avatar column comes before the column of the text
      expect(follows(time, screen.getByText('hello flat'))).toBe(true)
      expect(time.contains(screen.getByText('hello flat'))).toBe(false)
    })

    it('shows that time on hover or focus of the row only, and always where nothing can hover', () => {
      render({ isFirstOfGroup: false, time: '10:32' })
      const time = screen.getByTestId('message-time')
      const media = (rule: CSSStyleRule): string =>
        (rule.parentRule as CSSMediaRule | null)?.conditionText ?? ''
      const hidden = styleRules().filter(
        rule =>
          !rule.selectorText.replace(/::?-?[\w-]*$/, '').includes(':') &&
          matches(time, rule.selectorText) &&
          declared(rule, 'opacity') === '0'
      )
      // Hidden at rest, but only where a pointer can hover
      expect(hidden.length).toBeGreaterThan(0)
      for (const rule of hidden) expect(media(rule)).toMatch(/hover:\s*hover/)
      // Revealed by the hover of the row and by the focus inside it
      const reveals = (pseudo: RegExp): boolean =>
        styleRules().some(
          rule =>
            reachesWith(rule, pseudo, time) && declared(rule, 'opacity') === '1'
        )
      expect(reveals(HOVER)).toBe(true)
      expect(reveals(/:focus-within/)).toBe(true)
    })

    it('shows the pin, « edited » and the status next to its text, not in the gutter', () => {
      render({
        isFirstOfGroup: false,
        time: '10:32',
        isPinned: true,
        pinnedLabel: 'Pinned',
        editedLabel: 'edited',
        status: <span data-testid="tick">ticks</span>
      })
      const gutter = screen.getByTestId('message-time')
      expect(gutter.textContent).toBe('10:32')
      const text = screen.getByText('hello flat')
      for (const mark of [
        screen.getByTestId('message-pin-mark'),
        screen.getByText('edited'),
        screen.getByTestId('tick')
      ]) {
        expect(row().contains(mark)).toBe(true)
        expect(gutter.contains(mark)).toBe(false)
        expect(gutter.parentElement?.contains(mark)).toBe(false)
        // After the text, in its column
        expect(follows(text, mark)).toBe(true)
      }
    })

    it('renders no marks element at all when it has no pin, no « edited », no status', () => {
      render({ isFirstOfGroup: false, time: '10:32' })
      const gutter = screen.getByTestId('message-time')
      // The bare time of the gutter is the only caption of the row: an empty
      // one after the text would add a gap under every following message
      const captions = Array.from(
        row().querySelectorAll<HTMLElement>('.MuiTypography-caption')
      ).filter(
        caption => !gutter.contains(caption) && !caption.contains(gutter)
      )
      expect(captions).toEqual([])
    })

    it('puts its marks on the line of the text, right after it, not at the right edge', () => {
      render({
        isFirstOfGroup: false,
        time: '10:32',
        isPinned: true,
        pinnedLabel: 'Pinned',
        editedLabel: 'edited',
        status: <span data-testid="tick">ticks</span>
      })
      const text = screen.getByText('hello flat')
      const marks = screen.getByText('edited').closest('.MuiTypography-caption')
      if (!(marks instanceof HTMLElement)) throw new Error('no marks element')
      expect(follows(text, marks)).toBe(true)
      // Not pushed to the right edge by an auto margin
      expect(getComputedStyle(marks).marginLeft).not.toBe('auto')
      // In the same row as the text, not stacked under it
      const shared = marks.parentElement
      if (!shared?.contains(text))
        throw new Error('text and marks not siblings')
      expect(getComputedStyle(shared).flexDirection).not.toBe('column')
    })

    it('shows nothing but the time in the gutter of a plain message', () => {
      render({ isFirstOfGroup: false, time: '10:32' })
      const gutter = screen.getByTestId('message-time')
      expect(
        gutter.querySelector('[data-testid="message-pin-mark"]')
      ).toBeNull()
      expect(gutter.textContent).toBe('10:32')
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

  it('keeps a jumbo emoji, with no bubble', () => {
    render({ jumboEmoji: true, content: '🎉' })
    expect(screen.getByText('🎉')).toBeTruthy()
    expect(screen.queryByTestId('bubble-tail')).toBeNull()
    expect(row().getAttribute('data-flat')).toBe('true')
  })
})
