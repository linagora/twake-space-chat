import { useEffect, useRef, type RefObject } from 'react'

// A fold moves the timeline: done under a pressed pointer it would make the
// click on a message miss. `fold` must keep its identity.
export function useFoldAfterRelease(
  isOn: boolean,
  root: RefObject<HTMLElement | null>,
  fold: () => void
): { foldWhenFree: () => void; cancel: () => void } {
  const pressed = useRef<'none' | 'inside' | 'outside'>('none')
  const waiting = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (!isOn) return
    const press = (event: Event): void => {
      pressed.current =
        event.target instanceof Node && root.current?.contains(event.target)
          ? 'inside'
          : 'outside'
    }
    const release = (): void => {
      pressed.current = 'none'
      if (!waiting.current) return
      waiting.current = false
      // Zero delay: the click of this press runs first.
      timer.current = setTimeout(fold, 0)
    }
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('pointerup', release, true)
    document.addEventListener('pointercancel', release, true)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('pointercancel', release, true)
      clearTimeout(timer.current)
      waiting.current = false
      pressed.current = 'none'
    }
  }, [isOn, root, fold])
  return {
    foldWhenFree: () => {
      if (pressed.current === 'inside') return
      if (pressed.current === 'outside') waiting.current = true
      else fold()
    },
    cancel: () => {
      waiting.current = false
      clearTimeout(timer.current)
    }
  }
}
