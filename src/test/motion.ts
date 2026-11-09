// What moves on screen, as the browser reads it: the transitions and the
// entrance (CSS animation) of an element. jsdom computes the `transition` and
// `animation` shorthands from the inline style and the style sheets, not
// their longhands: read here from the shorthands.

export interface Motion {
  /** `opacity`, `transform`… ; the name of the keyframes for an animation. */
  property: string
  ms: number
  easing: string
}

/** The items of a list of transitions or animations: commas out of brackets. */
function itemsOf(list: string): string[] {
  const items: string[] = []
  let depth = 0
  let current = ''
  for (const char of list) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      items.push(current.trim())
      current = ''
    } else current += char
  }
  if (current.trim()) items.push(current.trim())
  return items
}

const EASING =
  /cubic-bezier\([^)]*\)|steps\([^)]*\)|ease-in-out|ease-in|ease-out|ease|linear/

function motionOf(item: string): Motion {
  const [first = ''] = /(\d*\.?\d+)(ms|s)\b/.exec(item) ?? []
  const ms = first.endsWith('ms')
    ? parseFloat(first)
    : first
      ? parseFloat(first) * 1000
      : 0
  return {
    property: item.split(/\s+/)[0] ?? '',
    ms,
    // CSS: no curve said is `ease`
    easing: EASING.exec(item)?.[0] ?? 'ease'
  }
}

/** The transitions written for `element`, inline or in a style sheet. */
export function transitionsOf(element: Element): Motion[] {
  const list = getComputedStyle(element).transition
  return list && list !== 'none' ? itemsOf(list).map(motionOf) : []
}

/** The transitions that fade or move `element`: what shows it coming in. */
export function fadesAndMovesOf(element: Element): Motion[] {
  return transitionsOf(element).filter(({ property }) =>
    ['opacity', 'transform', 'all'].includes(property)
  )
}

/** The CSS animation `element` plays when drawn (its entrance), if any. */
export function entranceOf(element: Element): Motion | null {
  const list = getComputedStyle(element).animation
  if (!list || list === 'none') return null
  const [first] = itemsOf(list).map(motionOf)
  return first && first.ms > 0 ? first : null
}

/** `element` and every element that holds it, up to the page. */
export function withAncestors(element: Element): Element[] {
  const chain: Element[] = []
  for (let at: Element | null = element; at; at = at.parentElement) {
    chain.push(at)
  }
  return chain
}

/** The longest fade or move on these elements, 0 when nothing moves. */
export function longestFadeOrMove(
  elements: readonly (Element | null)[]
): number {
  return Math.max(
    0,
    ...elements.flatMap(element =>
      element ? fadesAndMovesOf(element).map(({ ms }) => ms) : []
    )
  )
}

/**
 * The page prefers reduced motion (or not): `matchMedia` answers the
 * `prefers-reduced-motion: reduce` query with `prefers`, every other with no.
 */
export function preferReducedMotion(prefers: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: prefers && query.includes('prefers-reduced-motion: reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    // Still called by the theme provider; untyped (`never`) as in
    // renderInChatApp, or the lint flags them as deprecated
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
}
