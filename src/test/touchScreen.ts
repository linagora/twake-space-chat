import { declared } from './cssRules'

export interface Screen {
  width: number
  pointer: 'coarse' | 'fine'
  column?: number
}

export const PHONE: Screen = { width: 390, pointer: 'coarse' }
export const DESKTOP: Screen = { width: 1280, pointer: 'fine' }

function feature(name: string, value: string, screen: Screen): boolean {
  const coarse = screen.pointer === 'coarse'
  switch (name) {
    case 'pointer':
    case 'any-pointer':
      return value === (coarse ? 'coarse' : 'fine')
    case 'hover':
    case 'any-hover':
      return value === (coarse ? 'none' : 'hover')
    case 'max-width':
      return screen.width <= parseFloat(value)
    case 'min-width':
      return screen.width >= parseFloat(value)
    default:
      return false
  }
}

export function mediaMatches(query: string, screen: Screen): boolean {
  return query.split(',').some(part => {
    let text = part.trim().toLowerCase()
    const negated = text.startsWith('not ')
    if (negated) text = text.slice(4)
    const features = [...text.matchAll(/\(\s*([\w-]+)\s*:\s*([^)]+?)\s*\)/g)]
    const result = features.every(([, name = '', value = '']) =>
      feature(name, value.trim(), screen)
    )
    return negated ? !result : result
  })
}

const noMatchMedia = (window as { matchMedia?: unknown }).matchMedia

class ScreenQuery extends EventTarget implements MediaQueryList {
  onchange = null
  constructor(
    readonly matches: boolean,
    readonly media: string
  ) {
    super()
  }
  addListener(): void {
    return undefined
  }
  removeListener(): void {
    return undefined
  }
}

export function asTouchScreen(screen: Screen = PHONE): void {
  window.matchMedia = (query: string) =>
    new ScreenQuery(mediaMatches(query, screen), query)
}

export function restoreScreen(): void {
  ;(window as { matchMedia?: unknown }).matchMedia = noMatchMedia
}

function containerMatches(condition: string, screen: Screen): boolean {
  const width = screen.column ?? screen.width
  return [...condition.matchAll(/\(\s*([\w-]+)\s*:\s*([^)]+?)\s*\)/g)].every(
    ([, name = '', value = '']) =>
      feature(name, value.trim(), { ...screen, width })
  )
}

function rulesWithMedia(): { rule: CSSStyleRule; media: string[] }[] {
  const found: { rule: CSSStyleRule; media: string[] }[] = []
  const walk = (list: CSSRuleList, media: string[]): void => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) found.push({ rule, media })
      else if (rule instanceof CSSMediaRule)
        walk(rule.cssRules, [...media, rule.media.mediaText])
      else if (rule.cssText.startsWith('@container'))
        walk((rule as CSSGroupingRule).cssRules, [
          ...media,
          `@container ${(rule as CSSConditionRule).conditionText}`
        ])
      else if ('cssRules' in rule)
        walk((rule as CSSGroupingRule).cssRules, media)
    }
  }
  for (const sheet of document.styleSheets) walk(sheet.cssRules, [])
  return found
}

const matchesSelector = (
  element: Element,
  selector: string,
  state: string | null
): boolean => {
  let text = selector.trim()
  if (state !== null) text = text.split(state).join('')
  try {
    return element.matches(text || '*')
  } catch {
    return false
  }
}

export function rulesFor(
  element: Element,
  {
    screen = PHONE,
    state = null
  }: { screen?: Screen; state?: string | null } = {}
): CSSStyleRule[] {
  return rulesWithMedia()
    .filter(({ media }) =>
      media.every(query =>
        query.startsWith('@container ')
          ? containerMatches(query, screen)
          : mediaMatches(query, screen)
      )
    )
    .filter(({ rule }) =>
      rule.selectorText
        .split(',')
        .some(selector => matchesSelector(element, selector, state))
    )
    .map(({ rule }) => rule)
}

export function valueOf(
  element: Element,
  property: string,
  options: { screen?: Screen; state?: string | null } = {}
): string | null {
  const values = rulesFor(element, options)
    .map(rule => declared(rule, property))
    .filter((value): value is string => value !== null)
  return values.at(-1) ?? null
}

export function keepsClearOf(
  element: Element,
  side: 'top' | 'bottom' | 'left' | 'right',
  screen: Screen = PHONE
): boolean {
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (
      rulesFor(at, { screen }).some(rule =>
        rule.cssText.includes(`env(safe-area-inset-${side}`)
      )
    )
      return true
  }
  return false
}

export function lengthPx(value: string): number {
  const max = /^max\((.*)\)$/.exec(value.trim())
  if (max?.[1]) return Math.max(...max[1].split(',').map(lengthPx))
  const found = /^(-?[\d.]+)(px|rem)$/.exec(value.trim())
  if (!found) throw new Error(`not a length this spec reads: « ${value} »`)
  return parseFloat(found[1] ?? '') * (found[2] === 'rem' ? 16 : 1)
}

export function fontSizeOf(
  element: Element,
  options: { screen?: Screen } = {}
): number {
  for (let at: Element | null = element; at; at = at.parentElement) {
    const own = valueOf(at, 'font-size', options)
    if (own !== null) return lengthPx(own)
  }
  throw new Error('no font-size set around the element')
}
