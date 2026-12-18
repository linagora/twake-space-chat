import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

// CSS cannot transition a height to or from `auto`, so the parent sets a measured one.
export function useMeasuredHeight<T extends HTMLElement>(): {
  ref: RefObject<T | null>
  height: number | undefined
} {
  const ref = useRef<T>(null)
  const [height, setHeight] = useState<number>()
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const measure = (): void => {
      setHeight(node.offsetHeight)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])
  return { ref, height }
}
