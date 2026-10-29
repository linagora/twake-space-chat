const DELAY_MS = 500
const MOVE_PX = 10

/**
 * A finger or pen held on `element` for half a second: `onLongPress` gets the
 * place. iOS Safari sends no `contextmenu` on a long press, hence pointer
 * events. The click that follows the press is stopped, so that it opens
 * nothing. Returns the way to stop watching.
 */
export function watchLongPress(
  element: HTMLElement,
  onLongPress: (point: { top: number; left: number }) => void
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let start = { x: 0, y: 0 }
  let fired = false
  const cancel = (): void => {
    clearTimeout(timer)
  }
  const down = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return
    fired = false
    start = { x: event.clientX, y: event.clientY }
    cancel()
    timer = setTimeout(() => {
      fired = true
      onLongPress({ top: start.y, left: start.x })
    }, DELAY_MS)
  }
  const move = (event: PointerEvent): void => {
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_PX)
      cancel()
  }
  const click = (event: MouseEvent): void => {
    if (!fired) return
    fired = false
    event.preventDefault()
    event.stopPropagation()
  }
  element.addEventListener('pointerdown', down)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerup', cancel)
  element.addEventListener('pointercancel', cancel)
  element.addEventListener('click', click, true)
  return () => {
    cancel()
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerup', cancel)
    element.removeEventListener('pointercancel', cancel)
    element.removeEventListener('click', click, true)
  }
}
