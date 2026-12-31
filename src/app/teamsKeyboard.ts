// More than the bars that a browser shows and hides, less than any keyboard
const KEYBOARD_MIN_PX = 120

// iOS keeps the page as high as the screen behind the keyboard, and slides it
// up to the field: the header of the conversation leaves the tab. A dialog
// covers the whole screen, and that slide is the way to its last button.
export function keepPageAboveKeyboard(): void {
  const viewport = window.visualViewport
  if (!viewport) return
  const page = document.documentElement
  const fit = (): void => {
    const field = document.activeElement
    const isOpen =
      viewport.scale === 1 &&
      page.clientHeight - viewport.height > KEYBOARD_MIN_PX &&
      !field?.closest('[role="dialog"]')
    page.toggleAttribute('data-keyboard-open', isOpen)
    if (!isOpen) {
      page.style.removeProperty('height')
      return
    }
    const height = `${String(viewport.height)}px`
    page.style.setProperty('height', height, 'important')
    field?.scrollIntoView({ block: 'nearest' })
    window.scrollTo(0, 0)
  }
  // The scroll events of the frame come first: a chat that read one after it
  // became shorter would take its reader for gone up, and lose the last message
  const fitInFrame = (): void => {
    requestAnimationFrame(fit)
  }
  viewport.addEventListener('resize', fitInFrame)
  viewport.addEventListener('scroll', fitInFrame)
}
