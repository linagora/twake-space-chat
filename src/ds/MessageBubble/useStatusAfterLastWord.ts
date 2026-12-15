import { type RefObject, useLayoutEffect } from 'react'

import { placeFlatStatus } from './placeFlatStatus'

// A text that ends with one of these has no last line to follow: the status
// keeps the bottom right, under the block. A list is not one: its last item is
// text, so the status follows the last word of it
const BLOCK_END = 'pre, blockquote, table'

/** The last text node of the text of `root` that shows something, or null. */
function lastTextNode(root: Element): Text | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    // The status is in the box too, but it is not text to follow
    acceptNode: n =>
      n.textContent?.trim() && !n.parentElement?.closest('[data-flat-status]')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT
  })
  let last: Text | null = null
  for (let n = walker.nextNode(); n; n = walker.nextNode()) last = n as Text
  return last
}

/** Right edge and vertical middle of the last visible character of `node`. */
function lastCharRect(node: Text): DOMRect | null {
  const end = node.data.trimEnd().length
  const range = document.createRange()
  range.setStart(node, end - 1)
  range.setEnd(node, end)
  const rects = range.getClientRects()
  return rects.item(rects.length - 1)
}

/**
 * Puts the status right after the last word of the text, on the last line,
 * when that line has room; else leaves it at the bottom right of the box.
 *
 * How it works: a `ResizeObserver` on the box, started in a layout effect,
 * measures once before the first paint (and again for each new body), and
 * whenever the width changes (a window resize wraps the text elsewhere). A
 * measure reads the last character of the text with a `Range`, asks
 * `placeFlatStatus` for a place, and writes `left`/`top` straight on the
 * status element, which stays `position: absolute` (no React state, so no
 * second render). Moving the status never resizes the box, so it cannot loop. The CSS spacer at the end of the text keeps the room, so
 * the place exists exactly when the status fits.
 *
 * Used by: `FlatText`, for a message with no marks.
 *
 * @param box The text box, `position: relative`, as wide as its text.
 * @param status The status element, absolute inside the box.
 * @param isOn False with marks, which lay the status out themselves.
 * @param body The body of the message: a new one means new text to measure.
 */
export function useStatusAfterLastWord(
  box: RefObject<HTMLElement | null>,
  status: RefObject<HTMLElement | null>,
  isOn: boolean,
  body: unknown
): void {
  useLayoutEffect(() => {
    const boxEl = box.current
    const statusEl = status.current
    // No layout API (jsdom, in the specs): the status keeps its CSS place
    if (!isOn || !boxEl || !statusEl || typeof ResizeObserver === 'undefined') {
      return
    }
    const place = (): void => {
      const spot = measure(boxEl, statusEl)
      const px = (n: number | undefined): string =>
        n === undefined ? '' : `${String(n)}px`
      Object.assign(statusEl.style, {
        left: px(spot?.left),
        top: px(spot?.top),
        right: spot ? 'auto' : '',
        bottom: spot ? 'auto' : ''
      })
    }
    // Observing delivers a first measure before the first paint, and again
    // whenever the effect runs for a new body: no direct call needed
    const observer = new ResizeObserver(place)
    observer.observe(boxEl)
    return () => {
      observer.disconnect()
    }
  }, [box, status, isOn, body])
}

function measure(
  boxEl: HTMLElement,
  statusEl: HTMLElement
): { left: number; top: number } | null {
  const node = lastTextNode(boxEl)
  if (!node || node.parentElement?.closest(BLOCK_END)) return null
  const rect = lastCharRect(node)
  if (!rect) return null
  const boxRect = boxEl.getBoundingClientRect()
  const { width, height } = statusEl.getBoundingClientRect()
  return placeFlatStatus({
    lineRight: rect.right - boxRect.left,
    // The status line box has the line-height of the text: centre it on the
    // character, whose own box is shorter than the line
    lineTop: Math.max(0, rect.top + rect.height / 2 - height / 2 - boxRect.top),
    boxWidth: boxRect.width,
    statusWidth: width,
    gap: 8
  })
}
