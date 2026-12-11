/** @jest-environment jsdom */
// « All on the left », the layout of a flat row (Clément, 2026-12-04), after
// the screenshots of the real components:
// 1. the row stretches over the whole width whatever the length of the text,
//    its content column up to 900 px (2026-12-07, readability); the time of
//    the first message stands right after the name, a following message has
//    none;
// 2. on hover ONE strip floats ABOVE the row at its top right (Slack): it
//    never covers the time or the text, and the quick reactions of the hover
//    do not sit on the toolbar;
// 3. the hover box of a flat row has no vertical margin (the tint is the row).
//
// jsdom lays nothing out: the spec reads the rules of the page and the DOM.
// What only a browser can say (the real boxes) is in
// `e2e/tests/all-left-flat-rows.e2e.ts`.
//
// Hooks the implementation owes: those of `MessageBubble.flat.spec.tsx`
// (`data-flat`, `message-header`, `message-time`), the toolbar slot being the
// ancestor of `[data-message-toolbar]` that is `position: absolute`.
import { screen, within } from '@testing-library/react'

import { MessageHoverReactions } from '@/ds/MessageToolbar/MessageToolbar'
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
/** From a node up to the row, both included. */
const upToRow = (from: HTMLElement): HTMLElement[] => {
  const list: HTMLElement[] = []
  for (let n: HTMLElement | null = from; n; n = n.parentElement) {
    list.push(n)
    if (n === row()) break
  }
  return list
}
const px = (value: string): number => parseFloat(value) || 0
/** A length that is below zero, `calc(-0.5 * var(--twake-spacing))` included. */
const isNegative = (value: string): boolean => /^-|calc\(\s*-/.test(value)
const isZero = (value: string): boolean => ['', '0', '0px'].includes(value)
const isAuto = (value: string): boolean => value === 'auto'
/** `margin-inline-start: auto` may not be parsed by jsdom: read the rule too. */
const pushesToEnd = (node: HTMLElement): boolean => {
  const style = getComputedStyle(node)
  return (
    isAuto(style.marginLeft) ||
    isAuto(style.getPropertyValue('margin-inline-start')) ||
    isAuto(style.marginInlineStart)
  )
}
const grows = (node: HTMLElement): boolean => {
  const style = getComputedStyle(node)
  return (
    px(style.flexGrow) > 0 ||
    /^\s*[1-9]/.test(style.flex) ||
    style.width === '100%' ||
    style.alignSelf === 'stretch'
  )
}
const isRowFlex = (node: HTMLElement | null): boolean => {
  if (!node) return false
  const style = getComputedStyle(node)
  return style.display === 'flex' && !style.flexDirection.includes('column')
}
const toolbarSlot = (): HTMLElement => {
  const bar = document.querySelector<HTMLElement>('[data-message-toolbar]')
  if (!bar) throw new Error('no toolbar')
  const placed = upToRow(bar).find(
    node => getComputedStyle(node).position === 'absolute'
  )
  if (!placed) throw new Error('toolbar is not placed')
  return placed
}

describe('flat row: the whole width', () => {
  it('has no frame or column of the text that hugs its content', () => {
    render({ content: 'short' })
    for (const node of upToRow(screen.getByText('short'))) {
      if (node === row()) continue
      const parent = node.parentElement
      const style = getComputedStyle(node)
      // A block child, or a flex item that grows, or a column child stretched
      expect(style.width).not.toMatch(/^(fit-content|max-content|min-content)$/)
      expect(style.display).not.toBe('inline-flex')
      if (isRowFlex(parent)) {
        // The avatar column and the toolbar slot keep their size
        const isSide =
          node.contains(document.querySelector('[data-message-toolbar]')) ||
          style.flexShrink === '0'
        if (!isSide)
          expect([node.className, grows(node)]).toEqual([node.className, true])
      } else if (parent && getComputedStyle(parent).display === 'flex') {
        expect(['flex-start', 'flex-end', 'center', 'baseline']).not.toContain(
          style.alignSelf
        )
        expect(['flex-start', 'flex-end', 'center', 'baseline']).not.toContain(
          getComputedStyle(parent).alignItems
        )
      }
    }
  })

  it('has the time of the header right after the name, not pushed to the end of the row', () => {
    render({ time: '10:31' })
    const head = screen.getByTestId('message-header')
    const name = within(head).getByText('Alice Martin')
    const time = within(head).getByText(/10:31/)
    // The items of the header that hold the name and the time
    const item = (node: HTMLElement): HTMLElement => {
      const found = upToRow(node).find(n => n.parentElement === head)
      if (!found) throw new Error('not in the header')
      return found
    }
    const nameItem = item(name)
    const timeItem = item(time)
    // Side by side, the time next to the name
    expect(nameItem.nextElementSibling).toBe(timeItem)
    // Nothing spreads the two ends or pushes the time to the edge
    expect(getComputedStyle(head).justifyContent).not.toBe('space-between')
    expect(pushesToEnd(timeItem)).toBe(false)
    expect(grows(timeItem)).toBe(false)
    expect(grows(nameItem)).toBe(false)
  })

  it('has no time at all for a following message', () => {
    render({ isFirstOfGroup: false, content: 'ok', time: '10:32' })
    expect(screen.getByText('ok')).toBeTruthy()
    expect(screen.queryByTestId('message-time')).toBeNull()
    expect(screen.queryByText('10:32')).toBeNull()
  })
})

describe('flat row: the content column is capped at 900 px', () => {
  it('holds header, quote, text, attachment, reactions and thread in one column of at most 900 px', () => {
    render({
      quote: { author: 'Bob', text: 'Who brings the cake?' },
      children: <div data-testid="attachment">file</div>,
      reactions: <div data-testid="reactions">+1</div>,
      thread: <div data-testid="thread">3 replies</div>
    })
    const column = upToRow(screen.getByText('hello flat')).find(
      node => getComputedStyle(node).maxWidth === '900px'
    )
    if (!column) throw new Error('no column capped at 900 px')
    for (const inside of [
      screen.getByTestId('message-header'),
      screen.getByTestId('message-quote'),
      screen.getByText('hello flat'),
      screen.getByTestId('attachment'),
      screen.getByTestId('reactions'),
      screen.getByTestId('thread')
    ])
      expect(column.contains(inside)).toBe(true)
  })

  it('leaves the row itself, its tint and the avatar column out of the cap', () => {
    render({ content: 'a long text '.repeat(80) })
    const column = upToRow(screen.getByText(/a long text/)).find(
      node => getComputedStyle(node).maxWidth === '900px'
    )
    if (!column) throw new Error('no column capped at 900 px')
    expect(column.contains(screen.getByTestId('message-hover'))).toBe(false)
    expect(getComputedStyle(row()).maxWidth).not.toBe('900px')
    expect(
      getComputedStyle(screen.getByTestId('message-hover')).maxWidth
    ).not.toBe('900px')
  })

  it('shrinks below 900 px on a narrow screen: the column may be narrower', () => {
    render()
    const column = upToRow(screen.getByText('hello flat')).find(
      node => getComputedStyle(node).maxWidth === '900px'
    )
    if (!column) throw new Error('no column capped at 900 px')
    expect(getComputedStyle(column).minWidth).toMatch(/^(0|0px)$/)
  })
})

describe('flat row: the strip above the row on hover', () => {
  it('has its toolbar above the top edge of the row, never inside it', () => {
    render({ toolbar: <button type="button">More</button> })
    const style = getComputedStyle(toolbarSlot())
    expect(style.right).toMatch(/^-?\d/)
    // Its bottom at or just under the top edge: `bottom: 100%`-like (or any
    // set bottom that is not negative), or a negative `top`; a top of 0 or
    // more would sit on the time.
    const hasBottom = /^-?\d|^calc/.test(style.bottom)
    const isAbove = hasBottom
      ? !isNegative(style.bottom)
      : isNegative(style.top)
    expect(isAbove).toBe(true)
  })

  it('anchors the toolbar to the content column, not to the whole row', () => {
    render({
      content: 'short',
      toolbar: <button type="button">More</button>
    })
    const column = upToRow(screen.getByText('short')).find(
      node => getComputedStyle(node).maxWidth === '900px'
    )
    if (!column) throw new Error('no content column of 900 px')
    const bar = document.querySelector<HTMLElement>('[data-message-toolbar]')
    expect(column.contains(bar)).toBe(true)
  })

  it('leaves the toolbar slot out of the flow, so it adds no height to the row', () => {
    render({ toolbar: <button type="button">More</button> })
    expect(getComputedStyle(toolbarSlot()).position).toBe('absolute')
  })

  it('does not put the quick reactions of the hover over the toolbar', () => {
    render({
      toolbar: (
        <MessageHoverReactions
          label="Reactions"
          align="bubble"
          actions={[{ label: 'Thumb', icon: '+1', onClick: () => undefined }]}
        />
      )
    })
    const quick = document.querySelector<HTMLElement>(
      '[data-message-hover-reactions]'
    )
    if (!quick) throw new Error('no quick reactions')
    // Same strip: drawn inside the slot of the toolbar, side by side, or
    // anchored elsewhere than the toolbar (not both on the same right edge
    // at the same height)
    const slot = toolbarSlot()
    const sameStrip = slot.contains(quick)
    const q = getComputedStyle(quick)
    const s = getComputedStyle(slot)
    const sameCorner = q.right === s.right && q.bottom === s.bottom
    expect(sameStrip || !sameCorner).toBe(true)
  })
})

describe('flat row: the hover box', () => {
  it('has no vertical margin, negative or extra: the tint is the row itself', () => {
    render()
    const style = getComputedStyle(screen.getByTestId('message-hover'))
    expect([style.marginTop, style.marginBottom].every(isZero)).toBe(true)
  })
})
