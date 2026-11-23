/**
 * The closest ancestor of `element` that scrolls down (CSS `overflow-y:
 * auto`), or null. Used by: KeptPage (DetailPage), the room under the thread
 * windows (FloatingWindowsGap).
 */
export function scrollerOf(element: HTMLElement | null): HTMLElement | null {
  let parent = element?.parentElement ?? null
  while (parent && getComputedStyle(parent).overflowY !== 'auto') {
    parent = parent.parentElement
  }
  return parent
}
