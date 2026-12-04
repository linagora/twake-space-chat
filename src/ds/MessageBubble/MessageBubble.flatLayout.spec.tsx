/** @jest-environment jsdom */
// « All on the left », the layout of a flat row (Clément, 2026-12-04), after
// the screenshots of the real components:
// 1. the row and its column stretch over the whole width whatever the length
//    of the text, the time is at the END of the row (so every time of the
//    conversation is on one right edge), the name stays at the start;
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

  it('has the time of the header at the end of the row, the name at the start', () => {
    render({ time: '10:31' })
    const head = screen.getByTestId('message-header')
    const name = within(head).getByText('Alice Martin')
    const time = within(head).getByText(/10:31/)
    // The time, or one of its wrappers inside the header, is pushed to the end
    // (margin-inline-start: auto), or the header spreads its two ends
    const wrappers = upToRow(time).slice(
      0,
      upToRow(time).indexOf(head) // below the header
    )
    const pushed =
      wrappers.some(pushesToEnd) ||
      getComputedStyle(head).justifyContent === 'space-between'
    expect(pushed).toBe(true)
    expect(wrappers).not.toContain(name)
    // The name stays at the start: none of its wrappers is pushed
    for (const node of upToRow(name).slice(0, upToRow(name).indexOf(head)))
      expect(pushesToEnd(node)).toBe(false)
    // The header itself spans the column
    expect(grows(head) || getComputedStyle(head).display === 'flex').toBe(true)
  })

  it('has the time of a following message at the end of the row, whatever its text', () => {
    render({ isFirstOfGroup: false, content: 'ok', time: '10:32' })
    const time = screen.getByTestId('message-time')
    const wrapper = time.parentElement
    if (!wrapper) throw new Error('no line')
    // Either the time pushes itself to the end, or the text before it grows
    const text = screen.getByText('ok')
    const textSide = upToRow(text).find(node => node.parentElement === wrapper)
    expect(
      pushesToEnd(time) ||
        Boolean(textSide && grows(textSide)) ||
        getComputedStyle(wrapper).justifyContent === 'space-between'
    ).toBe(true)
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
