import { useEffect, useRef } from 'react'

/**
 * A « Show more » that leaves the page takes the focus with it. Returns what
 * the press calls; `focusAt` is given the first row it added.
 */
export function useFocusAfterMore(
  count: number,
  hasMore: boolean,
  focusAt: (index: number) => void
): () => void {
  const pressedAt = useRef<number | null>(null)
  useEffect(() => {
    const from = pressedAt.current
    if (from === null) return
    if (hasMore) {
      if (count > from) pressedAt.current = null
      return
    }
    pressedAt.current = null
    // Focus moved elsewhere during the fetch is left where the user put it
    if (document.activeElement === document.body) {
      focusAt(Math.min(from, count - 1))
    }
  })
  return () => {
    pressedAt.current = count
  }
}

export function focusRow(testId: string, index: number): void {
  document
    .querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)
    [index]?.focus()
}
