export const AFFECTED_WEBKIT =
  '(font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))'

export interface Engine {
  appleFont: boolean
  skipsOffScreen: boolean
  anchorName: boolean
  overflowClipMargin: boolean
}

export const CHROMIUM: Engine = {
  appleFont: false,
  skipsOffScreen: true,
  anchorName: true,
  overflowClipMargin: true
}
export const SAFARI_17: Engine = {
  appleFont: true,
  skipsOffScreen: false,
  anchorName: false,
  overflowClipMargin: false
}
export const SAFARI_18_3: Engine = {
  appleFont: true,
  skipsOffScreen: true,
  anchorName: false,
  overflowClipMargin: false
}
export const SAFARI_26: Engine = {
  appleFont: true,
  skipsOffScreen: true,
  anchorName: true,
  overflowClipMargin: false
}

const FEATURES: Record<string, keyof Engine> = {
  font: 'appleFont',
  'content-visibility': 'skipsOffScreen',
  'anchor-name': 'anchorName',
  'overflow-clip-margin': 'overflowClipMargin'
}

const matches = (condition: string, engine: Engine): boolean =>
  condition.split(' and ').every(part => {
    const feature = /\(([\w-]+):/.exec(part)?.[1] ?? ''
    const key = FEATURES[feature]
    const known = key !== undefined && engine[key]
    return part.startsWith('(not ') ? !known : known
  })

interface Skipping {
  contentVisibility: string
  containIntrinsicSize: string
  contain: string
}

export const containKeywords = (contain: string): string[] =>
  contain.split(/\s+/).filter(Boolean).sort()

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim()

const declaredIn = (rule: CSSStyleRule, property: string): string | null =>
  new RegExp(`(?:^|[{;\\s])${property}\\s*:\\s*([^;}]+)`)
    .exec(rule.cssText)?.[1]
    ?.trim() ?? null

export function skippingOf(
  element: Element,
  engine: Engine
): Skipping & { supportsConditions: string[] } {
  const seen: Skipping = {
    contentVisibility: '',
    containIntrinsicSize: '',
    contain: ''
  }
  const supportsConditions: string[] = []
  const apply = (rule: CSSStyleRule): void => {
    try {
      if (!element.matches(rule.selectorText)) return
    } catch {
      return
    }
    seen.contentVisibility =
      declaredIn(rule, 'content-visibility') ?? seen.contentVisibility
    seen.containIntrinsicSize =
      declaredIn(rule, 'contain-intrinsic-size') ?? seen.containIntrinsicSize
    seen.contain = declaredIn(rule, 'contain') ?? seen.contain
  }
  const walk = (list: CSSRuleList): void => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) apply(rule)
      else if ('conditionText' in rule && !('media' in rule)) {
        const supports = rule as CSSGroupingRule & { conditionText: string }
        const condition = squash(supports.conditionText)
        const sets = [...supports.cssRules].some(
          inner =>
            inner instanceof CSSStyleRule &&
            element.matches(inner.selectorText) &&
            (declaredIn(inner, 'content-visibility') !== null ||
              declaredIn(inner, 'contain') !== null)
        )
        if (sets) supportsConditions.push(condition)
        if (matches(condition, engine)) walk(supports.cssRules)
      } else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules)
    }
  }
  for (const sheet of document.styleSheets) walk(sheet.cssRules)
  return { ...seen, supportsConditions }
}
