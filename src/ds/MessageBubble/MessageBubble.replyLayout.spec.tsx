/** @jest-environment jsdom */
// Reply design B, asked by Clément, 2026-11-27, the geometry jsdom can say:
// the bubble overlaps the ghost by 12 px, with no ring nor border of its own
// (Clément, 2026-11-28: its shadow is the one of any bubble); an emoji-only
// reply (no bubble) overlaps nothing and draws nothing; the ghost of
// someone else starts past the avatar column; the quick reactions of the hover
// move right above the quote, one line of text high since its caption is no
// longer shown (Clément, 2026-12-02); the quoted author, in the same line
// between the arrow and the text, on every screen. Between the bubble and the ghost it covers, a gap that
// shows the wallpaper of the conversation, never a flat colour nor a line
// (Clément, 2026-11-28). Only declared styles are read, no layout: what shows
// on screen (the contour of the gap) is for the e2e test and the screenshots.
import { cleanup, screen, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { MessageHoverReactions } from '@/ds/MessageToolbar/MessageToolbar'
import { wallpaper } from '@/ds/wallpaper'
import { renderWithTheme } from '@/test/renderWithTheme'
import { arrowOf, ghostOf, nameOf } from '@/test/replyQuote'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const OVERLAP = 12

const message = (props: Partial<MessageBubbleProps> = {}): ReactElement => {
  return (
    <MessageBubble
      isOwn={false}
      author="Alice"
      content="Count me in"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup={false}
      toolbar={
        <MessageHoverReactions
          label="Quick reactions"
          align="bubble"
          actions={[{ label: 'Like', icon: '+', onClick: () => undefined }]}
        />
      }
      {...props}
    />
  )
}
const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(message(props))
}

const reply: Partial<MessageBubbleProps> = {
  quote: { author: 'Bob', text: 'Who brings the cake?', lead: 'Reply to ' }
}
const emojiReply: Partial<MessageBubbleProps> = {
  ...reply,
  content: '🎂',
  jumboEmoji: true
}

/** The weight of a selector: ids, then classes and attributes, then types. */
const weight = (full: string): number => {
  // `:where()` weighs nothing
  const selector = full.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '')
  return (
    (selector.match(/#[\w-]+/g)?.length ?? 0) * 10000 +
    (selector.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):[\w-]+/g)?.length ?? 0) * 100 +
    (selector.match(/(^|[\s>+~])[a-z]+/g)?.length ?? 0)
  )
}

/**
 * The value the cascade gives, media queries aside. `getComputedStyle` of
 * jsdom ignores the weight of selectors, which these styles rely on.
 */
function styleOf(element: Element, property: string): string {
  let value = ''
  let best = -1
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSStyleRule)) continue
      const declared = rule.style.getPropertyValue(property)
      if (!declared) continue
      for (const selector of rule.selectorText.split(/,(?![^(]*\))/)) {
        // A pseudo-element or a selector jsdom cannot read matches nothing
        if (selector.includes('::') || !element.matches(selector)) continue
        if (weight(selector) >= best) {
          best = weight(selector)
          value = declared
        }
      }
    }
  }
  return value
}

/** What the `::after` layer drawn over an element declares. */
function afterStyleOf(element: Element, property: string): string {
  return [...document.styleSheets]
    .flatMap(sheet => [...sheet.cssRules])
    .filter(rule => rule instanceof CSSStyleRule)
    .filter(
      rule =>
        rule.selectorText.endsWith('::after') &&
        element.matches(rule.selectorText.replace('::after', ''))
    )
    .map(rule => rule.style.getPropertyValue(property))
    .join('')
}

/** A length in px: sums of px, rem (16 px) and spacings (8 px); % left out. */
function px(length: string): number {
  // `calc(n * var(--twake-spacing))`, or the variable alone for one
  const flat = length.replace(
    /(?:calc\((-?[\d.]+) \* )?var\(--twake-spacing\)\)?/g,
    (_, times?: string) => `${String(Number(times ?? 1) * 8)}px`
  )
  return [...flat.matchAll(/(-?[\d.]+)(px|rem)/g)].reduce(
    (sum, [, number, unit]) => sum + Number(number) * (unit === 'rem' ? 16 : 1),
    0
  )
}

function there(element: Element | null): Element {
  if (!element) throw new Error('No element there')
  return element
}
const bubble = (): HTMLElement => screen.getByTestId('message-bubble')
const quote = (): HTMLElement => screen.getByTestId('message-quote')
/** The box that places the quote in the column of the message. */
const quoteBox = (): Element => there(quote().parentElement)
const columnGap = (): number =>
  px(styleOf(there(quoteBox().parentElement), 'gap'))
const rowBottom = (): string =>
  styleOf(screen.getByTestId('message-hover-reactions'), 'bottom')

/** From the top of the ghost, all the quote shows, to the top of the bubble. */
function quoteAboveBubble(): number {
  const ghost = ghostOf(quote())
  return (
    [
      [ghost, 'padding-top'],
      [ghost, 'line-height'],
      [ghost, 'padding-bottom'],
      [quoteBox(), 'margin-bottom']
    ] as const
  ).reduce(
    (sum, [element, property]) => sum + px(styleOf(element, property)),
    columnGap()
  )
}

afterEach(() => {
  for (const name of ['data-embedded', 'data-theme', 'data-wallpaper']) {
    document.documentElement.removeAttribute(name)
  }
})

describe('the quick reactions of the hover', () => {
  // One line of 18 px and the 8 px over it, then what shows under it: 6 px
  // over the bubble, or 8 px and the gap of the column with no overlap
  it.each([
    ['a reply', reply, 18 + 8 + 6],
    ['an own reply', { ...reply, isOwn: true }, 18 + 8 + 6],
    ['an emoji-only reply', emojiReply, 18 + 8 + 8 + 4]
  ])('stand just above the quote of %s', (_, props, height) => {
    renderBubble(props)

    expect(rowBottom()).toMatch(/^calc\(100% \+ /)
    // Above the quote, and touching it: the pointer reaches them (D493)
    expect(px(rowBottom())).toBe(height)
    expect(quoteAboveBubble()).toBe(height)
  })

  it('go under the bubble of a reply where the timeline would cut them', () => {
    renderBubble(reply)
    const row = screen.getByTestId('message-hover-reactions')

    row.setAttribute('data-below', '')

    expect(styleOf(row, 'top')).toBe('100%')
    expect(styleOf(row, 'bottom')).toBe('auto')
  })

  it('stay on top of the bubble of a message that answers nothing', () => {
    renderBubble()

    expect(rowBottom()).toBe('100%')
  })
})

describe.each([
  ['in Chat', false],
  ['inside Twake Space', true]
])('around the bubble of a reply, %s', (_, isEmbedded) => {
  beforeEach(() => {
    if (isEmbedded) document.documentElement.setAttribute('data-embedded', '')
  })

  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('a reply %s has the shadow of a message with no quote', (_who, isOwn) => {
    renderBubble({ isOwn })
    const usual = styleOf(bubble(), 'box-shadow')
    cleanup()
    renderBubble({ ...reply, isOwn })

    expect(usual).not.toBe('')
    expect(styleOf(bubble(), 'box-shadow')).toBe(usual)
  })

  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('draws nothing around an emoji-only reply %s', (_who, isOwn) => {
    renderBubble({ ...emojiReply, isOwn })

    expect(styleOf(bubble(), 'box-shadow')).toBe('none')
    expect(styleOf(bubble(), 'outline')).toBe('')
  })
})

describe('inside Twake Space, the line around a reply', () => {
  beforeEach(() => {
    document.documentElement.setAttribute('data-embedded', '')
  })

  it('stays on the bubble of someone else', () => {
    renderBubble(reply)

    expect(styleOf(bubble(), 'outline')).toMatch(/^1px solid/)
  })

  it('is not added to an own bubble', () => {
    renderBubble({ ...reply, isOwn: true })

    expect(styleOf(bubble(), 'outline')).toBe('')
  })
})

describe('the ghost bubble of a reply', () => {
  it('keeps its measures: small text on one line, cut by an ellipsis', () => {
    renderBubble(reply)
    const ghost = ghostOf(quote())

    expect(px(styleOf(ghost, 'font-size'))).toBe(13)
    expect(px(styleOf(ghost, 'line-height'))).toBe(18)
    expect(styleOf(ghost, 'max-width')).toContain('460px')
  })

  it('cuts the quoted text alone by an ellipsis, the arrow always whole', () => {
    renderBubble(reply)
    const ghost = ghostOf(quote())
    const text = within(ghost).getByText('Who brings the cake?')

    expect(styleOf(text, 'white-space')).toBe('nowrap')
    expect(styleOf(text, 'overflow')).toBe('hidden')
    expect(styleOf(text, 'text-overflow')).toBe('ellipsis')
    expect(styleOf(arrowOf(ghost), 'flex-shrink')).toBe('0')
  })

  it('holds the arrow, the author and the text side by side on one line', () => {
    renderBubble(reply)
    const ghost = ghostOf(quote())
    const name = nameOf(ghost, 'Bob')
    const text = within(ghost).getByText('Who brings the cake?')

    expect(styleOf(ghost, 'display')).toBe('flex')
    expect(styleOf(ghost, 'flex-direction')).not.toBe('column')
    expect(styleOf(ghost, 'flex-wrap')).not.toBe('wrap')
    const arrow = arrowOf(ghost)
    for (const [one, other] of [
      [arrow, name],
      [arrow, text],
      [name, text],
      [text, name]
    ] as [HTMLElement, HTMLElement][])
      expect(one.contains(other)).toBe(false)
  })

  it('never shrinks the author, whatever the length of the text: the text alone gives way', () => {
    renderBubble({
      quote: {
        author: 'Bob',
        text: 'Two more issues on keyboard navigation: on the list screen, press the arrow keys and the focus jumps'
      }
    })
    const ghost = ghostOf(quote())
    const name = nameOf(ghost, 'Bob')
    const text = within(ghost).getByText(/^Two more issues/)

    // jsdom has no layout: the name keeps its width in the flex line (it
    // cannot shrink, nor be cut by its own overflow below its content)...
    expect(styleOf(name, 'flex-shrink')).toBe('0')
    // ...and the text box can shrink below its content, cut by an ellipsis
    expect(styleOf(text, 'flex-shrink')).not.toBe('0')
    expect(['0', '0px']).toContain(styleOf(text, 'min-width') || '0')
    expect(styleOf(text, 'overflow')).toBe('hidden')
    expect(styleOf(text, 'text-overflow')).toBe('ellipsis')
  })

  it('caps the author by a length, never by a share of the ghost: a short text leaves a normal name whole', () => {
    renderBubble({ quote: { author: 'Alexandre', text: 'ok' } })
    const ghost = ghostOf(quote())
    const name = nameOf(ghost, 'Alexandre')
    let cap = ''
    for (let box: Element | null = name; box; box = box.parentElement) {
      cap = styleOf(box, 'max-width')
      if (cap || box === ghost) break
    }

    // The ghost fits its content: a % of it is a % of "ok" and the name is cut
    expect(cap).not.toContain('%')
    // A name of 40 characters at 13 px and more shows whole; 200 px at most
    // leaves the text some room in a column of 260 px
    expect(px(cap)).toBeGreaterThan(120)
    expect(px(cap)).toBeLessThanOrEqual(200)
  })

  it('cuts a very long author by an ellipsis, so that it pushes neither the text nor the ghost out of 460 px', () => {
    renderBubble({
      quote: { author: 'B'.repeat(200), text: 'Who brings the cake?' }
    })
    const ghost = ghostOf(quote())
    const name = nameOf(ghost, 'B'.repeat(200))
    const up = (property: string): string => {
      for (let box: Element | null = name; box; box = box.parentElement) {
        const value = styleOf(box, property)
        if (value) return value
        if (box === ghost) break
      }
      return ''
    }

    expect(up('white-space')).toBe('nowrap')
    expect(up('overflow')).toBe('hidden')
    expect(up('text-overflow')).toBe('ellipsis')
    // A cap of its own: the arrow and the text keep their place in 460 px
    expect(up('max-width')).toMatch(/\d/)
    expect(styleOf(ghost, 'max-width')).toContain('460px')
  })

  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('is overlapped by 12 px by the bubble %s', (_, isOwn) => {
    renderBubble({ ...reply, isOwn })

    expect(px(styleOf(quoteBox(), 'margin-bottom')) + columnGap()).toBe(
      -OVERLAP
    )
  })

  it('is not overlapped by an emoji-only reply', () => {
    renderBubble(emojiReply)

    expect(px(styleOf(quoteBox(), 'margin-bottom'))).toBe(0)
  })

  it.each([
    ['of someone else', {}],
    ['made of emoji only', emojiReply]
  ])('starts where the bubble %s does, past the avatar column', (_, props) => {
    renderBubble({ ...reply, ...props })

    const row = there(bubble().parentElement)
    const avatarColumn = there(row.firstElementChild)
    const place = px(styleOf(avatarColumn, 'width')) + px(styleOf(row, 'gap'))
    expect(place).toBeGreaterThan(0)
    // The logical side: with dir=rtl the avatar column is on the right
    expect(styleOf(quoteBox(), 'padding-left')).toBe('')
    expect(px(styleOf(quoteBox(), 'padding-inline-start'))).toBe(place)
  })

  it('sits above the text of the user, all on the left, in its column, at its left edge', () => {
    renderBubble({ ...reply, isOwn: true, isAllLeft: true })

    // A flat row has no bubble: the quote and the text share one column
    expect(screen.queryByTestId('message-bubble')).toBeNull()
    const text = screen.getByText('Count me in')
    const column = there(quoteBox().parentElement)
    expect(column.contains(text)).toBe(true)
    expect(
      Boolean(
        quote().compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
    // Not pushed in, nor out to the right: its left edge is the one of the text
    expect(px(styleOf(quoteBox(), 'padding-inline-start'))).toBe(0)
    expect(px(styleOf(quoteBox(), 'padding-left'))).toBe(0)
    expect(styleOf(quoteBox(), 'margin-left')).not.toMatch(/auto/)
    expect(styleOf(quoteBox(), 'align-self')).not.toMatch(/end/)
  })

  it('has no indent on an own reply, on the far side', () => {
    renderBubble({ ...reply, isOwn: true })

    expect(px(styleOf(quoteBox(), 'padding-left'))).toBe(0)
    expect(px(styleOf(quoteBox(), 'padding-inline-start'))).toBe(0)
  })
})

const gap = (): HTMLElement | null => screen.queryByTestId('message-quote-gap')

describe.each([
  ['of someone else', false],
  ['of the user', true]
])('the gap between the quote and the bubble %s', (_who, isOwn) => {
  it('is one decorative element of the bubble', () => {
    renderBubble({ ...reply, isOwn })

    const found = screen.queryAllByTestId('message-quote-gap')
    expect(found).toHaveLength(1)
    expect(bubble().contains(there(gap()))).toBe(true)
    expect(there(gap()).getAttribute('aria-hidden')).toBe('true')
    expect(there(gap()).textContent).toBe('')
  })

  it('takes no pointer: the quote under it stays clickable', () => {
    renderBubble({ ...reply, isOwn })

    expect(styleOf(there(gap()), 'pointer-events')).toBe('none')
  })

  it('draws no line', () => {
    renderBubble({ ...reply, isOwn })

    for (const property of ['border', 'border-top', 'outline', 'box-shadow']) {
      expect(['', 'none']).toContain(styleOf(there(gap()), property))
    }
  })

  it('shows only where the bubble covers the ghost, and its width above', () => {
    renderBubble({ ...reply, isOwn })

    const width = -px(styleOf(there(gap()), 'inset'))
    expect(width).toBeGreaterThan(0)
    // Everything under that height is cut off, the sides and the top kept
    expect(styleOf(there(gap()), 'clip-path')).toBe(
      `inset(0 0 calc(100% - ${String(width + OVERLAP)}px) 0)`
    )
  })

  it('takes the tint of its row over its whole surface', () => {
    renderBubble({ ...reply, isOwn })

    expect(afterStyleOf(there(gap()), 'background-color')).toBe(
      'var(--message-tint, transparent)'
    )
    expect(afterStyleOf(there(gap()), 'inset')).toBe('0')
  })

  it('is not there on a message that answers nothing', () => {
    renderBubble({ isOwn })

    expect(gap()).toBeNull()
  })

  it('is not there on an emoji-only reply', () => {
    renderBubble({ ...emojiReply, isOwn })

    expect(gap()).toBeNull()
  })
})

describe.each([
  ['in the light scheme', { theme: 'light' }, /chat-bg-light\.jpg/],
  ['in the dark scheme', { theme: 'dark' }, /chat-bg-dark\.jpg/],
  ['with no wallpaper', { theme: 'light', wallpaper: 'none' }, /^none$/],
  ['with no wallpaper, dark', { theme: 'dark', wallpaper: 'none' }, /^none$/],
  ['inside Twake Space', { theme: 'light', embedded: '' }, /^none$/],
  ['inside Twake Space, dark', { theme: 'dark', embedded: '' }, /^none$/]
])('the gap of a reply %s', (_, root, image) => {
  it('is painted as the conversation behind it', () => {
    renderWithTheme(
      <>
        <Box data-testid="conversation" sx={theme => wallpaper(theme)} />
        {message(reply)}
      </>
    )
    // The provider writes the scheme of its theme on the root as it mounts
    Object.assign(document.documentElement.dataset, root)
    const conversation = screen.getByTestId('conversation')

    expect(styleOf(conversation, 'background-image')).toMatch(image)
    // The image, its size and its anchor to the window make the gap and the
    // conversation one sheet; the colour is what shows without the image
    for (const property of [
      'background-color',
      'background-image',
      'background-size',
      'background-position',
      'background-attachment'
    ]) {
      expect([property, styleOf(there(gap()), property)]).toEqual([
        property,
        styleOf(conversation, property)
      ])
    }
    expect(styleOf(there(gap()), 'background-attachment')).toBe('fixed')
  })
})
