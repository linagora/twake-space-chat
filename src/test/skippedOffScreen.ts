// What the page says of the off-screen skipping of an element (D533), read
// from the rules the document holds, in the cascade order. jsdom applies no
// `@supports`, so the engine is chosen by the spec.

/** The condition that recognises a WebKit that puts back the remembered size
 * of a skipped element without the page zoom (18.2 to 18.4), by CSS alone. */
export const AFFECTED_WEBKIT =
  '(font: -apple-system-body) and (not (anchor-name: --a))'

interface Skipping {
  contentVisibility: string
  containIntrinsicSize: string
  contain: string
}

/** The keywords of a `contain` value, whatever their order. */
export const containKeywords = (contain: string): string[] =>
  contain.split(/\s+/).filter(Boolean).sort()

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim()

const declaredIn = (rule: CSSStyleRule, property: string): string | null =>
  new RegExp(`(?:^|[{;\\s])${property}\\s*:\\s*([^;}]+)`)
    .exec(rule.cssText)?.[1]
    ?.trim() ?? null

/**
 * The `content-visibility` and `contain-intrinsic-size` the element ends up
 * with, in an engine that matches `@supports` conditions when `affected`
 * (all of them are matched or none is: the one a spec cares about is
 * `AFFECTED_WEBKIT`; any other condition never matches).
 * `supportsConditions` lists the conditions of the `@supports` rules that
 * set `content-visibility` on the element.
 */
export function skippingOf(
  element: Element,
  affected: boolean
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
      else if ('conditionText' in rule) {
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
        if (affected && condition === squash(AFFECTED_WEBKIT))
          walk(supports.cssRules)
      } else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules)
    }
  }
  for (const sheet of document.styleSheets) walk(sheet.cssRules)
  return { ...seen, supportsConditions }
}
