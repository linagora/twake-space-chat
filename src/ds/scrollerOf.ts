export function scrollerOf(element: HTMLElement | null): HTMLElement | null {
  let parent = element?.parentElement ?? null
  while (parent && getComputedStyle(parent).overflowY !== 'auto') {
    parent = parent.parentElement
  }
  return parent
}
