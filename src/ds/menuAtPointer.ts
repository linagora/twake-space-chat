// Local design system: a right click on a message opens the menu of its
// « … » under the pointer (D171, D234), as a right click on an image of an
// album opens the menu of that image.
import { useRef, type MouseEvent as ReactMouseEvent } from 'react'

type Handler = (event: ReactMouseEvent<HTMLElement>) => void

/**
 * Sends a right click on an element to the menu button `findMenu` finds in
 * it, so that its menu opens at the pointer instead of the browser menu.
 *
 * How it works: the browser menu (Copy) is kept only when the right press
 * lands on the selected text (D747, updates D653); a selection elsewhere, in the page or
 * in the same bubble, gives the app menu. macOS (Chrome, Arc) selects the
 * word under the pointer when the right button goes down, before the
 * `contextmenu` event. So the press is tested against the selection when the
 * button goes down, in the capture phase, before the browser changes it, and
 * the answer is kept in a ref (no render needed). Any other selection is
 * cleared and the app menu opens. With no press (the keyboard menu key)
 * nothing says where the pointer is: any selected text keeps the browser
 * menu. An event from a portal (the viewer of an image) and one already
 * taken (a phone link and its own menu) keep theirs.
 *
 * Used by: MessageBubble (a message, the caption of an album) and AlbumTile
 * (an image of an album).
 *
 * @param findMenu - the menu button inside the element, or nothing when it has none.
 * @returns the handlers to spread on the element.
 */
export function useMenuAtPointer(
  findMenu: (root: HTMLElement) => HTMLElement | null | undefined
): { onMouseDownCapture: Handler; onContextMenu: Handler } {
  // Whether the right press landed on the selected text; null after any
  // other press, or with no press at all (the keyboard menu key): then any
  // selection at the contextmenu keeps the browser menu
  const pressedOnSelection = useRef<boolean | null>(null)
  return {
    onMouseDownCapture: event => {
      pressedOnSelection.current = isRightPress(event)
        ? isOnSelection(getSelection(), event.clientX, event.clientY)
        : null
    },
    onContextMenu: event => {
      const keepsBrowserMenu =
        pressedOnSelection.current ?? getSelection()?.toString() !== ''
      pressedOnSelection.current = null
      if (keepsBrowserMenu || !isOwnEvent(event)) return
      const menu = findMenu(event.currentTarget)
      if (!menu) return
      event.preventDefault()
      // No word stays highlighted under the menu
      getSelection()?.removeAllRanges()
      menu.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          clientX: event.clientX,
          clientY: event.clientY
        })
      )
    }
  }
}

/** A Ctrl click is the right click of a one-button Mac. */
const isRightPress = (event: ReactMouseEvent<HTMLElement>): boolean =>
  event.button === 2 || event.ctrlKey

/**
 * Whether the point (viewport coordinates) is on the selected text.
 *
 * How it works: a selection over several lines is drawn as one rectangle
 * per line (`Range.getClientRects`); the point is tested against each of
 * them, never against the box around them all, which also covers the empty
 * space beside a first or last line. The rectangles of two consecutive
 * lines do not touch (Chrome 157, 14px/1.5: 17 px high, 4 px apart) while
 * the browser paints the highlight with no gap: the point also counts when
 * it is in the gap between two of them (`isInGap`).
 *
 * Used by: useMenuAtPointer.
 */
function isOnSelection(
  selection: Selection | null,
  x: number,
  y: number
): boolean {
  if (!selection || selection.isCollapsed) return false
  const rects = Array.from({ length: selection.rangeCount }, (_, index) =>
    Array.from(selection.getRangeAt(index).getClientRects())
  ).flat()
  // Every pair is compared: bold or a link gives several rectangles for one
  // line, so the next rectangle is not always the next line. A selection
  // has a handful of them
  return rects.some(
    rect =>
      isInRect(rect, x, y) || rects.some(lower => isInGap(rect, lower, x, y))
  )
}

const isInRect = (rect: DOMRect, x: number, y: number): boolean =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom

/**
 * Whether the point is between two consecutive lines of the selection: in
 * the vertical gap between `upper` and `lower`, a gap smaller than the
 * height of `upper` (a line or more apart, they are not neighbours), and
 * within the horizontal extent the two share.
 */
const isInGap = (
  upper: DOMRect,
  lower: DOMRect,
  x: number,
  y: number
): boolean =>
  lower.top - upper.bottom < upper.height &&
  y > upper.bottom &&
  y < lower.top &&
  x >= Math.max(upper.left, lower.left) &&
  x <= Math.min(upper.right, lower.right)

/** Not taken yet, and from the element itself, not from one of its portals. */
const isOwnEvent = (event: ReactMouseEvent<HTMLElement>): boolean =>
  !event.defaultPrevented &&
  event.target instanceof Node &&
  event.currentTarget.contains(event.target)
