const SHORT_QUERY = '(min-width:769px)and(max-height:700px)and(pointer:fine)'

export function stubScreen(isShort: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: isShort && query.replace(/\s+/g, '') === SHORT_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
}

const commonBox = (a: Element, b: Element): Element => {
  let box: Element | null = a.parentElement
  while (box && !box.contains(b)) box = box.parentElement
  if (!box) throw new Error('no common box')
  return box
}

const childHolding = (box: Element, element: Element): Element => {
  const child = Array.from(box.children).find(item => item.contains(element))
  if (!child) throw new Error('no child holds it')
  return child
}

export function sideOf(
  anchor: Element,
  other: Element
): 'right' | 'left' | 'under' | 'over' {
  const box = commonBox(anchor, other)
  const style = getComputedStyle(box)
  const after = Boolean(
    childHolding(box, anchor).compareDocumentPosition(
      childHolding(box, other)
    ) & Node.DOCUMENT_POSITION_FOLLOWING
  )
  const isRow =
    style.display.includes('flex') && !style.flexDirection.startsWith('column')
  if (!isRow) return after ? 'under' : 'over'
  const isReversed = style.flexDirection === 'row-reverse'
  return after !== isReversed ? 'right' : 'left'
}

export function timeNode(root: ParentNode): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (/^\s*\d{1,2}:\d{2}(\s?[AP]M)?\s*$/i.test(node.textContent ?? '')) {
      return node as Text
    }
  throw new Error('no time')
}

export function sharesALine(a: Node, b: Node): boolean {
  const first = a instanceof Element ? a : a.parentElement
  const second = b instanceof Element ? b : b.parentElement
  if (!first || !second) return false
  let box: Element | null = first
  while (box && !box.contains(second)) box = box.parentElement
  if (!box) return false
  const style = getComputedStyle(box)
  return (
    style.display.includes('flex') && !style.flexDirection.startsWith('column')
  )
}
