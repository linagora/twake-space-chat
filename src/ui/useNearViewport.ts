import { useEffect, useRef, useState } from 'react'

/** Start this far before the row shows: one screen above and below. */
const ROOT_MARGIN = '100% 0px'

interface Shared {
  observer: IntersectionObserver
  waiting: Map<Element, () => void>
}

// One observer per scroll container, shared by every row of a list
const observers = new Map<Element | null, Shared>()

function scrollParent(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll|overlay/.test(getComputedStyle(p).overflowY)) return p
  }
  return null
}

function watch(
  el: Element,
  root: Element | null,
  onNear: () => void
): () => void {
  let shared = observers.get(root)
  if (!shared) {
    const waiting = new Map<Element, () => void>()
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const done = entry.isIntersecting
            ? waiting.get(entry.target)
            : undefined
          if (done) {
            waiting.delete(entry.target)
            observer.unobserve(entry.target)
            done()
          }
        }
      },
      { root, rootMargin: ROOT_MARGIN }
    )
    shared = { observer, waiting }
    observers.set(root, shared)
  }
  const { observer, waiting } = shared
  waiting.set(el, onNear)
  observer.observe(el)
  return () => {
    waiting.delete(el)
    observer.unobserve(el)
    if (waiting.size === 0) {
      observer.disconnect()
      observers.delete(root)
    }
  }
}

/**
 * Whether the element is, or has been, within a screen of the viewport (of its
 * scroll container). It stays true afterwards: what was fetched is kept. True
 * at once without IntersectionObserver. `T`: the element the ref goes on.
 * Used by: DeferredAvatar, ContactRow.
 */
export function useNearViewport<T extends Element = HTMLDivElement>(): [
  React.RefObject<T | null>,
  boolean
] {
  const ref = useRef<T>(null)
  const [isNear, setNear] = useState(
    typeof IntersectionObserver === 'undefined'
  )
  useEffect(() => {
    const el = ref.current
    if (isNear || !el) return
    return watch(el, scrollParent(el), () => {
      setNear(true)
    })
  }, [isNear])
  return [ref, isNear]
}
