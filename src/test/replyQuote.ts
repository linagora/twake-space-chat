// What the quote of a reply shows, and what it says to screen readers alone
// (Clément, 2026-12-02, amends D834): the arrow, the quoted author, the text. Told by the computed style, whatever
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
    // A space between boxes: a CSS gap is no character
    if (isHidden === hidden) words += `${node.nodeValue ?? ''} `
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

/**
 * The author as the eye reads it in the ghost: the one box that holds the
 * name alone, drawn (the copy of the caption is clipped to one pixel).
 */
export function nameOf(quote: Element, name: string): HTMLElement {
  const names = [...quote.querySelectorAll<HTMLElement>('*')].filter(
    node =>
      node.textContent.trim() === name &&
      ![node, ...ancestorsUpTo(node, quote)].some(isVisuallyHidden)
  )
  const shown = names.at(-1)
  if (!shown) throw new Error(`« ${name} » is not drawn in the quote`)
  return shown
}

function ancestorsUpTo(node: Element, root: Element): Element[] {
  const boxes: Element[] = []
  for (
    let box = node.parentElement;
    box && box !== root;
    box = box.parentElement
  )
    boxes.push(box)
  return boxes
}

/**
 * A style of `element`, or of the closest box above it (up to `root`) that
 * sets it: jsdom does not inherit.
 */
export function styleUp(
  element: Element,
  root: Element,
  property: string
): string {
  for (const box of [element, ...ancestorsUpTo(element, root)]) {
    const value = getComputedStyle(box).getPropertyValue(property)
    if (value) return value
  }
  return ''
}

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
