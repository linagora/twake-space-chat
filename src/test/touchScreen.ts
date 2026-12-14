// A phone in jsdom, which lays nothing out, matches no media query and
// computes no `:hover` (Emil skills audit, touch batch, D634, D635).
// Two ways in, whichever way a component asks for the screen:
// - `asTouchScreen()` answers `window.matchMedia` as a phone does (what
//   `useMediaQuery` reads);
// - `rulesFor` / `valueOf` read the style rules of the page and keep those
//   whose `@media` a phone matches, in the order of the sheet (the last one
//   wins, as for equal specificity), which is how `@media` in `sx` reaches
//   the element.
import { declared } from './cssRules'

export interface Screen {
  /** The width of the window, in px. */
  width: number
  pointer: 'coarse' | 'fine'
  /** The width of the container a `@container` rule asks about; the width of
   * the window when not given. */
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
      // A query this spec does not read (height, motion, colours): not matched
      return false
  }
}

/** Does the media query match the screen? « not all and (…) » and lists too. */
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

/** A MediaQueryList that never changes; `addListener` and `removeListener`
 * are only there because the DOM type still asks for them. */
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

/** From now on `window.matchMedia` answers as `screen` does; call
 * `restoreScreen` after the test (`afterEach`). */
export function asTouchScreen(screen: Screen = PHONE): void {
  // Not a jest.fn: `resetMocks` would empty it between two tests
  window.matchMedia = (query: string) =>
    new ScreenQuery(mediaMatches(query, screen), query)
}

export function restoreScreen(): void {
  ;(window as { matchMedia?: unknown }).matchMedia = noMatchMedia
}

/** Does the `@container name (max-width: …)` condition match the screen? */
function containerMatches(condition: string, screen: Screen): boolean {
  const width = screen.column ?? screen.width
  return [...condition.matchAll(/\(\s*([\w-]+)\s*:\s*([^)]+?)\s*\)/g)].every(
    ([, name = '', value = '']) =>
      feature(name, value.trim(), { ...screen, width })
  )
}

/** Every style rule of the page with the media queries (and `@container`
 * conditions, kept as « @container … ») around it. */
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

/**
 * The rules that reach `element` on `screen`, in the order of the sheets.
 * With `state` (`:hover`, `:active`) the element is taken as being in that
 * state: a selector that says it counts, one that does not counts too.
 */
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

/** The value the last rule that sets `property` on `element` gives it. */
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

/**
 * Does the element, or a box around it, ask to keep clear of the `side` of
 * the screen with `env(safe-area-inset-<side>)` (the notch, the home bar)
 * on `screen`?
 */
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

/** A length in px: `12px`, `0.9rem`, `max(16px, 0.9rem)` (1rem = 16 px). */
export function lengthPx(value: string): number {
  const max = /^max\((.*)\)$/.exec(value.trim())
  if (max?.[1]) return Math.max(...max[1].split(',').map(lengthPx))
  const found = /^(-?[\d.]+)(px|rem)$/.exec(value.trim())
  if (!found) throw new Error(`not a length this spec reads: « ${value} »`)
  return parseFloat(found[1] ?? '') * (found[2] === 'rem' ? 16 : 1)
}

/** `font-size` as the element inherits it: its own, else its parent's. */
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
