import { useCallback, useRef, type RefObject } from 'react'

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

export function useSelectedText(button: RefObject<HTMLElement | null>): {
  capture: () => void
  text: () => string
} {
  // A click on a control may clear the selection: kept as the menu opens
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
