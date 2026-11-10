// Local design system: a right click on a message opens the menu of its
// « … » under the pointer (D171, D234), as a right click on an image of an
// album opens the menu of that image.
import { useRef, type MouseEvent as ReactMouseEvent } from 'react'

type Handler = (event: ReactMouseEvent<HTMLElement>) => void

/**
 * Sends a right click on an element to the menu button `findMenu` finds in
 * it, so that its menu opens at the pointer instead of the browser menu.
 *
 * How it works: macOS (Chrome, Arc) selects the word under the pointer when
 * the right button goes down, before the `contextmenu` event. So the
 * selection is read when the button goes down, in the capture phase, before
 * the browser changes it, and kept in a ref (no render needed). A selection
 * that was there before keeps the browser menu (Copy); one made by the click
 * itself is cleared and the app menu opens. An event from a portal (the
 * viewer of an image) and one already taken (a phone link and its own menu)
 * keep theirs.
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
  // The selection when the right button went down; null after any other
  // press, or with no press at all (the keyboard menu key): then the
  // selection at the contextmenu decides
  const selectionAtPress = useRef<string | null>(null)
  return {
    onMouseDownCapture: event => {
      // A Ctrl click is the right click of a one-button Mac
      selectionAtPress.current =
        event.button === 2 || event.ctrlKey ? selectedText() : null
    },
    onContextMenu: event => {
      const selected = selectionAtPress.current ?? selectedText()
      selectionAtPress.current = null
      if (selected || !isOwnEvent(event)) return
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

const selectedText = (): string => getSelection()?.toString() ?? ''

/** Not taken yet, and from the element itself, not from one of its portals. */
const isOwnEvent = (event: ReactMouseEvent<HTMLElement>): boolean =>
  !event.defaultPrevented &&
  event.target instanceof Node &&
  event.currentTarget.contains(event.target)
