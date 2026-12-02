// What the quote of a reply shows, and what it says to screen readers alone
// (Clément, 2026-12-02, amends D834). Told by the computed style, whatever
// the class names.

/** The arrow, as text (U+FE0E), never as an emoji. */
export const ARROW = '\u21A9\uFE0E'

/** Clipped to one pixel: off the screen, still read aloud. */
function isVisuallyHidden(element: Element): boolean {
  const { position, width, height, overflow } = getComputedStyle(element)
  return (
    position === 'absolute' &&
    width === '1px' &&
    height === '1px' &&
    overflow === 'hidden'
  )
}

function wordsOf(root: Element, hidden: boolean): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let words = ''
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    let isHidden = false
    for (
      let box = node.parentElement;
      box && box !== root;
      box = box.parentElement
    ) {
      isHidden ||= isVisuallyHidden(box)
    }
    if (isHidden === hidden) words += node.nodeValue ?? ''
  }
  return (
    words
      .replace(/\s+/g, ' ')
      // The space after the arrow may be a character or a CSS gap
      .replace(/\uFE0E\s*/, `${ARROW.slice(1)} `)
      .trim()
  )
}

/** The words the eye reads in `root`, in order. */
export const shownWords = (root: Element): string => wordsOf(root, false)

/** The words of `root` only a screen reader gets. */
export const hiddenWords = (root: Element): string => wordsOf(root, true)

/** The one element that holds the arrow alone. */
export function arrowOf(quote: Element): HTMLElement {
  const arrows = [...quote.querySelectorAll<HTMLElement>('*')].filter(
    node => node.textContent.trim() === ARROW
  )
  const arrow = arrows.at(-1)
  if (!arrow) throw new Error('No arrow in the quote')
  return arrow
}

/** The ghost bubble: the box of the quote with rounded corners of 16 px. */
export function ghostOf(quote: Element): HTMLElement {
  const ghosts = [quote, ...quote.querySelectorAll('*')].filter(
    node => getComputedStyle(node).borderRadius === '16px'
  )
  const [ghost] = ghosts
  if (ghosts.length !== 1 || !(ghost instanceof HTMLElement)) {
    throw new Error(`${String(ghosts.length)} ghosts in the quote, not one`)
  }
  return ghost
}
