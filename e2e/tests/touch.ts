// A touch screen in the desktop Chromium of the runner, which has neither
// `hasTouch` nor a media emulation of the pointer: every media query on
// `hover` and `pointer` is read as a phone reads it. The page keeps its mouse
// (the runner has no finger): a pointer resting on an element is the `:hover`
// a tap leaves behind on a phone until the next tap elsewhere.
import { type Fixtures } from './flows'

/**
 * From now on the page answers as a touch screen: `matchMedia` (MUI
 * `useMediaQuery`) and the `@media` rules of every style sheet, those added
 * later too. To call before the page loads (before `signIn`).
 */
export async function emulateTouchScreen({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.addInitScript(() => {
    // `(hover: hover)` is true on the runner and false on a phone: swapped,
    // the runner answers each query as the phone does
    const swap = (query: string): string =>
      query
        .replace(
          /\((any-)?hover:\s*(hover|none)\)/g,
          (_all, any: string | undefined, value: string) =>
            `(${any ?? ''}hover: ${value === 'hover' ? 'none' : 'hover'})`
        )
        .replace(
          /\((any-)?pointer:\s*(fine|coarse)\)/g,
          (_all, any: string | undefined, value: string) =>
            `(${any ?? ''}pointer: ${value === 'fine' ? 'coarse' : 'fine'})`
        )
    const matchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => matchMedia(swap(query))
    const seen = new WeakSet<CSSRule>()
    const sweep = (rules: CSSRuleList | readonly CSSRule[]): void => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule && !seen.has(rule)) {
          seen.add(rule)
          const next = swap(rule.media.mediaText)
          if (next !== rule.media.mediaText) rule.media.mediaText = next
        }
        if ('cssRules' in rule) sweep((rule as CSSGroupingRule).cssRules)
      }
    }
    const sweepSheet = (sheet: CSSStyleSheet | null | undefined): void => {
      try {
        if (sheet) sweep(sheet.cssRules)
      } catch {
        // A sheet of another origin cannot be read: it has no such rule
      }
    }
    // Emotion in production inserts its rules one by one
    const insertRule = CSSStyleSheet.prototype.insertRule
    CSSStyleSheet.prototype.insertRule = function (rule, index) {
      const at = insertRule.call(this, rule, index)
      sweepSheet(this)
      return at
    }
    // In development it adds a <style> per rule
    new MutationObserver(mutations => {
      for (const mutation of mutations) {
        const target = mutation.target
        if (target instanceof HTMLStyleElement) sweepSheet(target.sheet)
        if (target.parentElement instanceof HTMLStyleElement)
          sweepSheet(target.parentElement.sheet)
        mutation.addedNodes.forEach(node => {
          if (
            node instanceof HTMLStyleElement ||
            node instanceof HTMLLinkElement
          )
            sweepSheet(node.sheet)
        })
      }
    }).observe(document, {
      childList: true,
      subtree: true,
      characterData: true
    })
    document.addEventListener('DOMContentLoaded', () => {
      for (const sheet of Array.from(document.styleSheets)) sweepSheet(sheet)
    })
    window.addEventListener('load', () => {
      for (const sheet of Array.from(document.styleSheets)) sweepSheet(sheet)
    })
  })
}

/** What a hover may change: the look of `selector` and of what it holds. */
export async function lookOf(
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string
): Promise<string[]> {
  return browser.evaluate(css => {
    const element = document.querySelector(css)
    if (!element) throw new Error(`nothing matches ${css}`)
    // Done with every transition: the look it settles on
    document.getAnimations().forEach(animation => {
      try {
        animation.finish()
      } catch {
        // An endless animation (a spinner) has no end
      }
    })
    const properties = [
      'background-color',
      'color',
      'opacity',
      'box-shadow',
      'border-color',
      'text-decoration-line',
      'transform',
      'visibility'
    ]
    return [element, ...Array.from(element.querySelectorAll('*'))]
      .slice(0, 60)
      .map(node => {
        const style = getComputedStyle(node)
        return properties
          .map(name => `${name}: ${style.getPropertyValue(name)}`)
          .join('; ')
      })
  }, selector)
}

/** Moves the pointer onto the middle of `selector`: the hover a tap leaves. */
export async function restOn(
  fixtures: Fixtures,
  selector: string
): Promise<void> {
  const box = await fixtures.browser.locator(selector).first().boundingBox()
  if (!box) throw new Error(`${selector} is not on screen`)
  await fixtures.browser.mouse.move(
    box.x + box.width / 2,
    box.y + box.height / 2
  )
}

/** Moves the pointer off every control: the top left corner of the page. */
export async function restAway({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.mouse.move(1, 1)
}

/**
 * The opacity `selector` is drawn with: its own times those of every element
 * around it (a hidden toolbar hides its buttons).
 */
export function drawnOpacityOf(
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string
): Promise<number> {
  return browser.evaluate(css => {
    let opacity = 1
    for (
      let at: Element | null = document.querySelector(css);
      at;
      at = at.parentElement
    )
      opacity *= Number(getComputedStyle(at).opacity)
    return opacity
  }, selector)
}

/**
 * A finger held on `selector` at (`x`, `y`) of the page for `ms`, then
 * lifted, with the click a phone sends after it: the events of a long
 * press, which the runner cannot make.
 */
export async function longPress(
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string,
  { x, y }: { x: number; y: number },
  ms = 700
): Promise<void> {
  await browser.evaluate(
    async ([css, left, top, hold]) => {
      const element = document.querySelector(css)
      if (!element) throw new Error(`nothing matches ${css}`)
      const init = {
        bubbles: true,
        cancelable: true,
        pointerType: 'touch',
        isPrimary: true,
        clientX: left,
        clientY: top
      }
      element.dispatchEvent(new PointerEvent('pointerdown', init))
      await new Promise(resolve => setTimeout(resolve, hold))
      element.dispatchEvent(new PointerEvent('pointerup', init))
      element.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          clientX: left,
          clientY: top
        })
      )
      return true
    },
    [selector, x, y, ms] as [string, number, number, number]
  )
}

/**
 * `selector`, an element around it or one in it asks for the safe area of
 * `side` (`env(safe-area-inset-<side>)`): it is 0 on the desktop, so what is
 * read is that the style asks for it.
 */
export function asksForSafeArea(
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string,
  side: 'top' | 'bottom' | 'left' | 'right'
): Promise<boolean> {
  return browser.evaluate(
    ([css, edge]) => {
      const target = document.querySelector(css)
      if (!target) throw new Error(`nothing matches ${css}`)
      const inset = `safe-area-inset-${edge}`
      const rules: CSSStyleRule[] = []
      const collect = (list: CSSRuleList): void => {
        for (const rule of Array.from(list)) {
          if (rule instanceof CSSStyleRule && rule.cssText.includes(inset))
            rules.push(rule)
          if ('cssRules' in rule) collect((rule as CSSGroupingRule).cssRules)
        }
      }
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          collect(sheet.cssRules)
        } catch {
          // A sheet of another origin
        }
      }
      const asking = Array.from(document.querySelectorAll('*')).filter(
        element =>
          (element as HTMLElement).style.cssText.includes(inset) ||
          rules.some(rule => {
            try {
              return element.matches(rule.selectorText)
            } catch {
              return false
            }
          })
      )
      return asking.some(
        element => element.contains(target) || target.contains(element)
      )
    },
    [selector, side] as [string, string]
  )
}
