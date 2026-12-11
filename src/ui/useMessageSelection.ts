import { useCallback, useRef, type RefObject } from 'react'

/**
 * The text selected inside `root`, trimmed; empty when nothing is selected,
 * or the selection reaches outside `root` or lies in a quoted message.
 */
export function selectedTextIn(root: Element | null): string {
  const selection = window.getSelection()
  if (!root || !selection || selection.rangeCount === 0) return ''
  if (selection.isCollapsed) return ''
  const { commonAncestorContainer: ancestor } = selection.getRangeAt(0)
  const element =
    ancestor instanceof Element ? ancestor : ancestor.parentElement
  if (
    !root.contains(ancestor) ||
    element?.closest('[data-testid="message-quote"]')
  ) {
    return ''
  }
  return selection.toString().trim()
}

/**
 * What the user selected in the body of the message of `button` (its « … »)
 * at the moment its menu opened: a click on a control may clear the
 * selection, so `capture` is called as the menu opens, and `text` gives what
 * it kept.
 *
 * Used by: MessageToolbarFor.
 */
export function useMessageSelection(button: RefObject<HTMLElement | null>): {
  capture: () => void
  text: () => string
} {
  const kept = useRef('')
  const capture = useCallback((): void => {
    kept.current = selectedTextIn(
      button.current
        ?.closest('[data-message]')
        ?.querySelector('[data-message-hover]') ?? null
    )
  }, [button])
  const text = useCallback((): string => kept.current, [])
  return { capture, text }
}
