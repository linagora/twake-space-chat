/** @jest-environment jsdom */
// Reply design B, asked by Clément, 2026-11-27, the geometry jsdom can say:
// the bubble overlaps the ghost by 12 px and has a 2 px ring of the page
// background; an emoji-only reply (no bubble) has neither; the ghost of
// someone else starts past the avatar column; the quick reactions of the hover
// move above the quote. Only declared styles are read, no layout: what shows
// on screen is for the e2e test and the screenshots.
import { screen } from '@testing-library/react'

import { MessageHoverReactions } from '@/ds/MessageToolbar/MessageToolbar'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const RING = /0 0 0 2px var\(--conversation-ground,/
const OVERLAP = 12

const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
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

const reply: Partial<MessageBubbleProps> = {
  quote: { author: 'Bob', text: 'Who brings the cake?', lead: 'Reply to ' }
}
const emojiReply: Partial<MessageBubbleProps> = {
  ...reply,
  content: '🎂',
  jumboEmoji: true
}

/** The weight of a selector: ids, then classes and attributes, then types. */
const weight = (selector: string): number =>
  (selector.match(/#[\w-]+/g)?.length ?? 0) * 10000 +
  (selector.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):[\w-]+/g)?.length ?? 0) * 100 +
  (selector.match(/(^|[\s>+~])[a-z]+/g)?.length ?? 0)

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

/** From the top of the caption to the top of the bubble. */
function quoteAboveBubble(): number {
  const [caption, ghost] = [...quote().children] as [Element, Element]
  return (
    [
      [caption, 'line-height'],
      [caption, 'margin-bottom'],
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
  document.documentElement.removeAttribute('data-embedded')
})

describe('the quick reactions of the hover', () => {
  it.each([
    ['a reply', reply],
    ['an own reply', { ...reply, isOwn: true }],
    ['an emoji-only reply', emojiReply]
  ])('stand just above the quote of %s', (_, props) => {
    renderBubble(props)

    expect(rowBottom()).toMatch(/^calc\(100% \+ /)
    // Above the quote, and touching it: the pointer reaches them (D493)
    expect(px(rowBottom())).toBe(quoteAboveBubble())
    expect(quoteAboveBubble()).toBeGreaterThan(0)
  })

  it('stay on top of the bubble of a message that answers nothing', () => {
    renderBubble()

    expect(rowBottom()).toBe('100%')
  })
})

describe.each([
  ['in Chat', false],
  ['inside Twake Space', true]
])('the ring of the page background, %s', (_, isEmbedded) => {
  beforeEach(() => {
    if (isEmbedded) document.documentElement.setAttribute('data-embedded', '')
  })

  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('sets the bubble of a reply %s apart', (_who, isOwn) => {
    renderBubble({ ...reply, isOwn })

    expect(styleOf(bubble(), 'box-shadow')).toMatch(RING)
  })

  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('is not on a message %s that answers nothing', (_who, isOwn) => {
    renderBubble({ isOwn })

    expect(styleOf(bubble(), 'box-shadow')).not.toMatch(/2px/)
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

  it('stays on the bubble of someone else, with the ring', () => {
    renderBubble(reply)

    expect(styleOf(bubble(), 'outline')).toMatch(/^1px solid/)
  })

  it('is not added to an own bubble', () => {
    renderBubble({ ...reply, isOwn: true })

    expect(styleOf(bubble(), 'outline')).toBe('')
  })
})

describe('the ghost bubble of a reply', () => {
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
    ['of the user, all on the left', { isOwn: true, isAllLeft: true }],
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

  it('has no indent on an own reply, on the far side', () => {
    renderBubble({ ...reply, isOwn: true })

    expect(px(styleOf(quoteBox(), 'padding-left'))).toBe(0)
    expect(px(styleOf(quoteBox(), 'padding-inline-start'))).toBe(0)
  })
})
