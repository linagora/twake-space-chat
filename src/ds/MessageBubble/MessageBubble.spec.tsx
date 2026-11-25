/** @jest-environment jsdom */
// Emil skills audit (break-ui, report E #4, #5), asked by Clément,
// 2026-11-09: user text in Arabic or Hebrew reads in its own order, the
// `!`, `?` and numbers at its end on the right side (D632).
import { screen, within } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const ARABIC = 'مرحبا بالجميع! الاجتماع في 10:30'
const HEBREW_NAME = 'שלום כהן'

const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice"
      content="hello"
      time="10:31"
      isFirstOfGroup
      {...props}
    />
  )
}

describe('MessageBubble, text written right to left', () => {
  it('a message in Arabic takes its direction from its words', () => {
    renderBubble({ content: ARABIC })

    expect(screen.getByText(ARABIC)).toBeTruthy()
    expect(isolatesText(ARABIC)).toBe(true)
  })

  it('an author named in Hebrew keeps their name in its order', () => {
    renderBubble({ author: HEBREW_NAME })

    expect(screen.getByText(HEBREW_NAME)).toBeTruthy()
    expect(isolatesText(HEBREW_NAME)).toBe(true)
  })

  it('a quoted message in Arabic keeps its author and its words in their order', () => {
    renderBubble({ quote: { author: HEBREW_NAME, text: ARABIC } })

    expect(screen.getByTestId('message-quote').textContent).toContain(ARABIC)
    expect(isolatesText(HEBREW_NAME, screen.getByTestId('message-quote'))).toBe(
      true
    )
    expect(isolatesText(ARABIC, screen.getByTestId('message-quote'))).toBe(true)
  })

  it('a message in English is left as it is: nothing turns it around', () => {
    renderBubble({ content: 'Meeting at 10:30!' })

    // dir="auto" reads English left to right: the same box serves both
    expect(screen.getByText('Meeting at 10:30!')).toBeTruthy()
    expect(screen.getByText('Meeting at 10:30!').closest('[dir="rtl"]')).toBe(
      null
    )
  })
})

// Clément, 2026-11-25 (updates D746): the reactions still straddle the foot
// of the bubble, on its left, but on the band of the time: the time stays
// inside the bubble on the right, the pills take their place in its last row
// beside it (the bubble widens when needed, the pills never cover the time
// or the ticks), and the bubble keeps the same margin at its foot with or
// without reactions: no empty band between the time and the pills.
describe('MessageBubble, the reactions on the band of the time', () => {
  /** A length of the theme in px, the spacing unit being 8 px. */
  const px = (length: string): number =>
    length
      .replace(/var\(--twake-spacing\)/g, '8px')
      .replace(/calc|[()]/g, '')
      .split('+')
      .reduce(
        (sum, term) =>
          sum +
          term.split('*').reduce((product, factor) => {
            const value = /^\s*(\d*\.?\d+)(px)?\s*$/.exec(factor)?.[1]
            if (value === undefined)
              throw new Error(`Length not understood: « ${length} »`)
            return product * Number(value)
          }, 1),
        0
      )

  const padding = (
    props: Partial<MessageBubbleProps>
  ): { top: number; bottom: number } => {
    const { container, unmount } = renderWithTheme(
      <MessageBubble
        isOwn={false}
        author="Alice"
        content="hello"
        time="10:31"
        isFirstOfGroup
        {...props}
      />
    )
    const style = getComputedStyle(
      within(container).getByTestId('message-bubble')
    )
    const box = { top: px(style.paddingTop), bottom: px(style.paddingBottom) }
    unmount()
    return box
  }

  const pill = <div data-testid="reactions">💜</div>

  /** The closest box that holds both elements. */
  const commonBox = (a: Element, b: Element): HTMLElement => {
    let box: HTMLElement | null = a.parentElement
    while (box && !box.contains(b)) box = box.parentElement
    if (!box) throw new Error('no common box')
    return box
  }

  const follows = (first: Node, second: Node): boolean =>
    (first.compareDocumentPosition(second) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
    0

  /** A row read left to right: a flex row, not reversed, not in rtl. */
  const isLeftToRightRow = (box: HTMLElement): boolean => {
    const style = getComputedStyle(box)
    return (
      style.display.includes('flex') &&
      (style.flexDirection === '' || style.flexDirection === 'row') &&
      box.closest('[dir="rtl"]') === null
    )
  }

  /** Pushed to the right of its row: by an auto margin or the row's alignment. */
  const isPushedRight = (time: HTMLElement, row: HTMLElement): boolean => {
    for (
      let node: HTMLElement | null = time;
      node && node !== row;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node)
      if (style.marginLeft === 'auto' || style.marginInlineStart === 'auto')
        return true
    }
    return ['space-between', 'flex-end', 'end', 'right'].includes(
      getComputedStyle(row).justifyContent
    )
  }

  /** In the flow of its row: nothing takes it out to float over the time. */
  const isInFlow = (node: HTMLElement, row: HTMLElement): boolean => {
    for (
      let box: HTMLElement | null = node;
      box && box !== row;
      box = box.parentElement
    )
      if (['absolute', 'fixed'].includes(getComputedStyle(box).position))
        return false
    return true
  }

  it.each([
    ['comfortable', false, false, 8],
    ['compact', true, false, 6],
    ['comfortable own', false, true, 8],
    ['compact own', true, true, 6]
  ])(
    'a %s bubble keeps the same margin at its foot with or without reactions',
    (_layout, isDense, isOwn, expected) => {
      const bare = padding({ isDense, isOwn })
      const reacted = padding({ isDense, isOwn, reactions: pill })
      expect(reacted.bottom).toBe(bare.bottom)
      expect(reacted.bottom).toBe(expected)
      expect(reacted.top).toBe(bare.top)
    }
  )

  it('a bubble without reactions keeps the same margin above and under its text', () => {
    const bare = padding({})
    expect(bare.bottom).toBe(bare.top)
    expect(bare.bottom).toBe(8)
  })

  describe.each([
    ['of someone else', false],
    ['of the user', true]
  ])('a message %s', (_whose, isOwn) => {
    it('has its reactions in its bubble, on the left of the row of the time', () => {
      renderBubble({ isOwn, content: 'ok', reactions: pill })
      const bubble = screen.getByTestId('message-bubble')
      const reactions = screen.getByTestId('reactions')
      const time = screen.getByText('10:31')
      const text = screen.getByText('ok')

      expect(bubble.contains(reactions)).toBe(true)
      const row = commonBox(reactions, time)
      expect(bubble.contains(row)).toBe(true)
      // Side by side: the reactions on the left, the time on the right
      expect(isLeftToRightRow(row)).toBe(true)
      expect(follows(reactions, time)).toBe(true)
      expect(isPushedRight(time, row)).toBe(true)
      // One band under the text, no line of its own for the time
      expect(row.contains(text)).toBe(false)
      expect(follows(text, row)).toBe(true)
    })

    it('keeps its reactions in the flow of that row: they never cover the time or the ticks', () => {
      renderBubble({ isOwn, reactions: pill, status: <span>✓</span> })
      const reactions = screen.getByTestId('reactions')
      const row = commonBox(reactions, screen.getByText('✓'))

      expect(isLeftToRightRow(row)).toBe(true)
      expect(isInFlow(reactions, row)).toBe(true)
      expect(row.textContent).toContain('10:31')
    })

    it('under an image, has its reactions in the bottom row of its bubble, on the left of the time', () => {
      renderBubble({
        isOwn,
        content: null,
        reactions: pill,
        children: <div data-testid="image">image</div>
      })
      const bubble = screen.getByTestId('message-bubble')
      const reactions = screen.getByTestId('reactions')
      const time = screen.getByText('10:31')
      const image = screen.getByTestId('image')

      expect(bubble.contains(reactions)).toBe(true)
      const row = commonBox(reactions, time)
      expect(bubble.contains(row)).toBe(true)
      expect(row.contains(image)).toBe(false)
      expect(follows(image, row)).toBe(true)
      expect(isLeftToRightRow(row)).toBe(true)
      expect(follows(reactions, time)).toBe(true)
      expect(isInFlow(reactions, row)).toBe(true)
      expect(isPushedRight(time, row)).toBe(true)
    })
  })

  it('shows its reactions once', () => {
    renderBubble({ reactions: pill })
    expect(screen.getAllByTestId('reactions')).toHaveLength(1)
  })

  // D800, D801: with a thread row (« N comments ») at the foot of the bubble,
  // the time row keeps the time alone; the pills come under the thread row,
  // on its left, so that they never cover its faces.
  describe('with a thread row', () => {
    const threadRow = <div data-testid="thread-row">3 comments</div>

    describe.each([
      ['of someone else', false],
      ['of the user', true]
    ])('a message %s', (_whose, isOwn) => {
      it('has its reactions in its bubble, under the thread row', () => {
        renderBubble({ isOwn, reactions: pill, thread: threadRow })
        const bubble = screen.getByTestId('message-bubble')
        const reactions = screen.getByTestId('reactions')
        const thread = screen.getByTestId('thread-row')

        expect(bubble.contains(reactions)).toBe(true)
        expect(bubble.contains(thread)).toBe(true)
        expect(thread.contains(reactions)).toBe(false)
        expect(follows(thread, reactions)).toBe(true)
      })

      it('keeps the time alone in its row, above the thread row', () => {
        renderBubble({
          isOwn,
          content: 'ok',
          reactions: pill,
          thread: threadRow,
          status: <span>✓</span>
        })
        const bubble = screen.getByTestId('message-bubble')
        const reactions = screen.getByTestId('reactions')
        const thread = screen.getByTestId('thread-row')
        const time = screen.getByText('10:31')

        expect(bubble.contains(time)).toBe(true)
        expect(follows(screen.getByText('ok'), time)).toBe(true)
        expect(follows(time, thread)).toBe(true)
        // The row of the time holds the time and the ticks, never the pills
        const timeRow = commonBox(time, screen.getByText('✓'))
        expect(timeRow.contains(reactions)).toBe(false)
        // Not in one row: the thread row lies between the time and the pills
        expect(commonBox(reactions, time).contains(thread)).toBe(true)
      })

      it('shows its reactions once', () => {
        renderBubble({ isOwn, reactions: pill, thread: threadRow })
        expect(screen.getAllByTestId('reactions')).toHaveLength(1)
      })
    })

    /** The box the thread row takes in the bubble: the parent of the row. */
    const slotOf = (
      props: Partial<MessageBubbleProps>
    ): CSSStyleDeclaration => {
      renderBubble({ thread: threadRow, ...props })
      const slot = screen.getByTestId('thread-row').parentElement
      if (!slot) throw new Error('no slot')
      return getComputedStyle(slot)
    }

    /** A signed length in px: `-8px`, `calc(-1 * var(--twake-spacing))`. */
    const signedPx = (length: string): number => {
      const minus = /-(?=\d|\.\d)/
      return minus.test(length)
        ? -px(length.replace(minus, ''))
        : px(length || '0px')
    }

    it.each([
      ['comfortable', false, 8],
      ['compact', true, 6]
    ])(
      'a %s bubble without reactions runs its thread row down to its round foot',
      (_layout, isDense, padding) => {
        const slot = slotOf({ isDense })
        expect(signedPx(slot.marginBottom)).toBe(-padding)
        expect(slot.borderRadius).toBe('0 0 16px 16px')
      }
    )

    it.each([
      ['comfortable', false],
      ['compact', true]
    ])(
      'a %s bubble with reactions stops its thread row at its padding, square, for the band of the pills',
      (_layout, isDense) => {
        const slot = slotOf({ isDense, reactions: pill })
        expect(signedPx(slot.marginBottom)).toBe(0)
        expect(['0', '0px', '0 0 0 0', '0px 0px 0px 0px']).toContain(
          slot.borderRadius
        )
      }
    )

    it('without reactions, ends its bubble with the thread row', () => {
      renderBubble({ thread: threadRow })
      const bubble = screen.getByTestId('message-bubble')
      const thread = screen.getByTestId('thread-row')

      expect(screen.queryByTestId('reactions')).toBe(null)
      // No row for the pills after the thread row
      const after = [...bubble.querySelectorAll('*')].filter(
        node => follows(thread, node) && !thread.contains(node)
      )
      expect(after).toEqual([])
    })
  })
})

// Clément, 2026-11-19: a forwarded message read as written by the forwarder.
// It says « Forwarded message », with a small icon, at the top of its bubble.
describe('MessageBubble, a forwarded message', () => {
  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('a forwarded message %s says so in its bubble', (_whose, isOwn) => {
    renderBubble({ isOwn, forwardedLabel: 'Forwarded message' })

    expect(screen.getByText('Forwarded message')).toBeTruthy()
    expect(screen.getByTestId('message-forwarded-mark').textContent).toBe(
      'Forwarded message'
    )
  })

  it('the mark comes before the words of the message', () => {
    renderBubble({ content: 'the news', forwardedLabel: 'Forwarded message' })

    const mark = screen.getByTestId('message-forwarded-mark')
    expect(
      mark.compareDocumentPosition(screen.getByText('the news')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('its icon is decoration: a screen reader hears the words alone', () => {
    renderBubble({ forwardedLabel: 'Forwarded message' })

    const icon = screen
      .getByTestId('message-forwarded-mark')
      .querySelector('svg')
    expect(icon).not.toBe(null)
    expect(icon?.closest('[aria-hidden="true"]')).not.toBe(null)
  })

  it.each([
    ['without a label', {}],
    ['with a null label', { forwardedLabel: null }]
  ])('a message somebody wrote, %s, has no mark', (_case, props) => {
    renderBubble(props)

    expect(screen.queryByTestId('message-forwarded-mark')).toBe(null)
  })
})
