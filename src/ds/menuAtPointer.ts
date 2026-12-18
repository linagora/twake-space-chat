import { useRef, type MouseEvent as ReactMouseEvent } from 'react'

type Handler = (event: ReactMouseEvent<HTMLElement>) => void

export function useMenuAtPointer(
  findMenu: (root: HTMLElement) => HTMLElement | null | undefined
): { onMouseDownCapture: Handler; onContextMenu: Handler } {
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

const isRightPress = (event: ReactMouseEvent<HTMLElement>): boolean =>
  event.button === 2 || event.ctrlKey

function isOnSelection(
  selection: Selection | null,
  x: number,
  y: number
): boolean {
  if (!selection || selection.isCollapsed) return false
  const rects = Array.from({ length: selection.rangeCount }, (_, index) =>
    Array.from(selection.getRangeAt(index).getClientRects())
  ).flat()
  return rects.some(
    rect =>
      isInRect(rect, x, y) || rects.some(lower => isInGap(rect, lower, x, y))
  )
}

const isInRect = (rect: DOMRect, x: number, y: number): boolean =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom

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

const isOwnEvent = (event: ReactMouseEvent<HTMLElement>): boolean =>
  !event.defaultPrevented &&
  event.target instanceof Node &&
  event.currentTarget.contains(event.target)
