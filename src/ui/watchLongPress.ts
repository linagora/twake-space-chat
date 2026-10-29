const DELAY_MS = 500
const MOVE_PX = 10
// The click that ends a press comes right after it
const CLICK_WINDOW_MS = 400

/**
 * A finger or pen held on `element` for half a second: `onLongPress` gets the
 * place. iOS Safari sends no `contextmenu` on a long press, hence pointer
 * events. The click that ends the press is stopped wherever it lands (on the
 * row, or on the backdrop of the menu just opened), so that it opens and
 * closes nothing. Returns the way to stop watching.
 */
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
    // No click may follow (a cancelled press): do not wait for one
    if (release !== undefined) {
      clearTimeout(release)
      release = setTimeout(stopSwallowing, CLICK_WINDOW_MS)
    }
  }
  const down = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return
    stopSwallowing()
    start = { x: event.clientX, y: event.clientY }
    cancel()
    timer = setTimeout(() => {
      document.addEventListener('click', swallow, true)
      // Held on: the window starts when the finger leaves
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
  element.addEventListener('keydown', stopSwallowing)
  return () => {
    cancel()
    stopSwallowing()
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerup', end)
    element.removeEventListener('pointercancel', end)
    element.removeEventListener('keydown', stopSwallowing)
  }
}
