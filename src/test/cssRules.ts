export function styleRules(): CSSStyleRule[] {
  const rules: CSSStyleRule[] = []
  const walk = (list: CSSRuleList): void => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) rules.push(rule)
      else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules)
    }
  }
  for (const sheet of document.styleSheets) walk(sheet.cssRules)
  return rules
}

export const reachesWith = (
  rule: CSSStyleRule,
  pseudo: RegExp,
  element: Element
): boolean =>
  rule.selectorText.split(',').some(selector => {
    if (!new RegExp(pseudo.source).test(selector)) return false
    try {
      return element.matches(
        selector.replace(new RegExp(pseudo.source, 'g'), '').trim() || '*'
      )
    } catch {
      return false
    }
  })

export const HOVER = /:hover/
export const BEFORE = /::?before/

export const hoverRules = (element: Element): CSSStyleRule[] => {
  const reached = [element, ...element.querySelectorAll('*')]
  return styleRules().filter(rule =>
    reached.some(at => reachesWith(rule, HOVER, at))
  )
}

export const underlining = (rules: CSSStyleRule[]): string[] =>
  rules
    // Read from the text of the declarations: jsdom leaves the
    // `textDecoration` of a rule empty
    .filter(rule => /text-decoration[\w-]*:[^;]*underline/.test(rule.cssText))
    .map(rule => rule.cssText)

export const declared = (rule: CSSStyleRule, property: string): string | null =>
  new RegExp(`(?:^|[{;\\s])${property}\\s*:\\s*([^;}]+)`)
    .exec(rule.cssText)?.[1]
    ?.trim() ?? null

export function colourIn(value: string): string {
  const variable = /var\((--[\w-]+)/.exec(value)?.[1]
  if (variable) {
    const set = styleRules()
      .filter(rule => !rule.selectorText.includes('dark'))
      .map(rule => rule.style.getPropertyValue(variable).trim())
      .find(Boolean)
    if (set) return colourIn(set)
  }
  const found = /#[\da-f]{3,8}\b|rgba?\([^)]*\)/i.exec(value)?.[0]
  if (!found) throw new Error(`no colour this spec reads in « ${value} »`)
  return found
}

export function hueOf(colour: string): number {
  const hex = /^#([\da-f]{6}|[\da-f]{3})\b/i.exec(colour)?.[1]
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(colour)
  let channels: number[]
  if (hex) {
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map(c => c + c)
            .join('')
        : hex
    channels = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16))
  } else if (rgb) {
    channels = [rgb[1], rgb[2], rgb[3]].map(Number)
  } else {
    throw new Error(`not a colour this spec reads: « ${colour} »`)
  }
  const [r, g, b] = channels.map(c => c / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return NaN
  const d = max - min
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

export const isBlue = (value: string): boolean => {
  const hue = hueOf(colourIn(value))
  return hue >= 180 && hue <= 260
}

export function iconOf(link: Element): string | null {
  const first = [...link.childNodes].find(
    node => node.nodeType !== Node.TEXT_NODE || node.textContent?.trim()
  )
  if (first instanceof Element && first.closest('[aria-hidden="true"]'))
    return first.outerHTML
  const before = styleRules().find(
    rule =>
      reachesWith(rule, BEFORE, link) &&
      /(mask|background)(-image)?\s*:[^;]*url\(/.test(rule.cssText)
  )
  return before?.cssText ?? null
}

export function strengthOf(value: string): number {
  const mix = /color-mix\(.*?(\d+(?:\.\d+)?)%/.exec(value)
  if (mix) return Number(mix[1]) / 100
  const rgba = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(value)
  if (rgba) return Number(rgba[1])
  if (value.includes('transparent') || value === '') return 0
  return 1
}

export function restBackground(link: HTMLElement): string {
  const computed = getComputedStyle(link).backgroundColor
  if (computed) return computed
  const matches = (rule: CSSStyleRule): boolean => {
    try {
      return link.matches(rule.selectorText)
    } catch {
      return false
    }
  }
  const set = styleRules()
    .filter(rule => !/:hover|::?before|::?after/.test(rule.selectorText))
    .filter(matches)
    .map(rule => declared(rule, 'background-color'))
    .filter((value): value is string => value !== null)
  return set.at(-1) ?? ''
}

const expectBlue = (value: string): void => {
  expect({ value, isBlue: isBlue(value) }).toEqual({ value, isBlue: true })
}

export function expectPill(link: HTMLElement): void {
  const style = getComputedStyle(link)
  expect(style.textDecorationLine || style.textDecoration).toMatch(/none/)
  expect(style.borderRadius).toBe('4px')
  expect(style.paddingLeft).not.toMatch(/^(0(px)?)?$/)
  expect(style.paddingRight).not.toMatch(/^(0(px)?)?$/)
  expectBlue(style.color)
  const rest = restBackground(link)
  expect(strengthOf(rest)).toBeGreaterThan(0)
  expectBlue(rest)

  const hover = hoverRules(link)
  expect(underlining(hover)).toEqual([])
  const hoverBackgrounds = hover
    .map(rule => declared(rule, 'background-color'))
    .filter((value): value is string => value !== null)
  expect(hoverBackgrounds).not.toEqual([])
  for (const value of hoverBackgrounds) {
    expectBlue(value)
    expect(strengthOf(value)).toBeGreaterThan(strengthOf(rest))
  }
}

export function styleRulesFor(reduce: boolean): CSSStyleRule[] {
  const rules: CSSStyleRule[] = []
  const walk = (list: CSSRuleList): void => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) rules.push(rule)
      else if ('media' in rule && 'cssRules' in rule) {
        const query = (rule as CSSMediaRule).media.mediaText
        const isReduce = /prefers-reduced-motion:\s*reduce/.test(query)
        const isAllowed = /prefers-reduced-motion:\s*no-preference/.test(query)
        if (isReduce ? reduce : isAllowed ? !reduce : false) {
          walk(rule.cssRules as CSSRuleList)
        }
      } else if ('cssRules' in rule) walk(rule.cssRules as CSSRuleList)
    }
  }
  for (const sheet of document.styleSheets) walk(sheet.cssRules)
  return rules
}

export function declaredWhile(
  element: Element,
  pseudo: RegExp,
  property: string,
  reduce: boolean
): string | null {
  const values = styleRulesFor(reduce)
    .filter(rule => reachesWith(rule, pseudo, element))
    .map(rule => declared(rule, property))
    .filter((value): value is string => value !== null)
  return values.at(-1) ?? null
}

export function rulesForReducedTransparency(element: Element): CSSStyleRule[] {
  const rules: CSSStyleRule[] = []
  const walk = (list: CSSRuleList, isIn: boolean): void => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) {
        const reaches = rule.selectorText.split(',').some(selector => {
          try {
            return element.matches(selector.trim())
          } catch {
            return false
          }
        })
        if (isIn && reaches) rules.push(rule)
      } else if ('cssRules' in rule) {
        const query =
          'media' in rule ? (rule as CSSMediaRule).media.mediaText : ''
        walk(
          (rule as CSSGroupingRule).cssRules,
          isIn || /prefers-reduced-transparency:\s*reduce/.test(query)
        )
      }
    }
  }
  for (const sheet of document.styleSheets) walk(sheet.cssRules, false)
  return rules
}
