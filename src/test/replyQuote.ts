export const ARROW = '\u21A9\uFE0E'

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

export const shownWords = (root: Element): string => wordsOf(root, false)

export const hiddenWords = (root: Element): string => wordsOf(root, true)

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

export function arrowOf(quote: Element): HTMLElement {
  const arrows = [...quote.querySelectorAll<HTMLElement>('*')].filter(
    node => node.textContent.trim() === ARROW
  )
  const arrow = arrows.at(-1)
  if (!arrow) throw new Error('No arrow in the quote')
  return arrow
}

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
