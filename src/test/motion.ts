export interface Motion {
  property: string
  ms: number
  easing: string
}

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
    easing: EASING.exec(item)?.[0] ?? 'ease'
  }
}

export function transitionsOf(element: Element): Motion[] {
  const list = getComputedStyle(element).transition
  return list && list !== 'none' ? itemsOf(list).map(motionOf) : []
}

export function fadesAndMovesOf(element: Element): Motion[] {
  return transitionsOf(element).filter(({ property }) =>
    ['opacity', 'transform', 'all'].includes(property)
  )
}

export function entranceOf(element: Element): Motion | null {
  const list = getComputedStyle(element).animation
  if (!list || list === 'none') return null
  const [first] = itemsOf(list).map(motionOf)
  return first && first.ms > 0 ? first : null
}

export function withAncestors(element: Element): Element[] {
  const chain: Element[] = []
  for (let at: Element | null = element; at; at = at.parentElement) {
    chain.push(at)
  }
  return chain
}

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

export function preferReducedMotion(prefers: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: prefers && query.includes('prefers-reduced-motion: reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
}
