import { useEffect, useEffectEvent, type RefObject } from 'react'

const DELAY_MS = 500
const MOVE_PX = 10
const CLICK_WINDOW_MS = 400
const taken = new WeakSet<Event>()

export function watchLongPress(
  element: HTMLElement,
  onLongPress: (point: { top: number; left: number }) => void
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let release: ReturnType<typeof setTimeout> | undefined
  let start = { x: 0, y: 0 }
  const swallow = (event: MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    stopSwallowing()
  }
  function stopSwallowing(): void {
    clearTimeout(release)
    release = undefined
    document.removeEventListener('click', swallow, true)
  }
  const cancel = (): void => {
    clearTimeout(timer)
  }
  const end = (): void => {
    cancel()
    if (release !== undefined) {
      clearTimeout(release)
      release = setTimeout(stopSwallowing, CLICK_WINDOW_MS)
    }
  }
  const down = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' || taken.has(event)) return
    taken.add(event)
    stopSwallowing()
    start = { x: event.clientX, y: event.clientY }
    cancel()
    timer = setTimeout(() => {
      document.addEventListener('click', swallow, true)
      release = setTimeout(stopSwallowing, 60_000)
      onLongPress({ top: start.y, left: start.x })
    }, DELAY_MS)
  }
  const move = (event: PointerEvent): void => {
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_PX)
      cancel()
  }
  element.addEventListener('pointerdown', down)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerup', end)
  element.addEventListener('pointercancel', end)
  element.addEventListener('pointerleave', end)
  element.addEventListener('keydown', stopSwallowing)
  return () => {
    cancel()
    stopSwallowing()
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerup', end)
    element.removeEventListener('pointercancel', end)
    element.removeEventListener('pointerleave', end)
    element.removeEventListener('keydown', stopSwallowing)
  }
}

export function useLongPressAround(
  ref: RefObject<HTMLElement | null>,
  around: string,
  onLongPress: (point: { top: number; left: number }) => void
): void {
  const onPress = useEffectEvent(onLongPress)
  useEffect(() => {
    const target = ref.current?.closest<HTMLElement>(around)
    if (!target) return
    return watchLongPress(target, point => {
      onPress(point)
    })
  }, [ref, around])
}
