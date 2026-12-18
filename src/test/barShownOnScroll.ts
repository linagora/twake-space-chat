import { act, fireEvent } from '@testing-library/react'

const GREY = 'rgba(128, 128, 128, 0.45)'

function flatten(list: CSSRuleList): CSSStyleRule[] {
  return [...list].flatMap(rule => {
    if (rule instanceof CSSStyleRule) return [rule]
    return 'cssRules' in rule ? flatten(rule.cssRules as CSSRuleList) : []
  })
}

function applies(element: Element, selector: string): boolean {
  const bare = selector.replace(/::[\w-]+/g, '').replace(/:hover/g, '')
  try {
    return element.matches(bare.trim() === '' ? '*' : bare)
  } catch {
    return false
  }
}

function rulesFor(element: Element): CSSStyleRule[] {
  return [...document.styleSheets]
    .flatMap(sheet => flatten(sheet.cssRules))
    .filter(rule => applies(element, rule.selectorText))
}

const isHover = (rule: CSSStyleRule): boolean =>
  rule.selectorText.includes(':hover')

const text = (rules: CSSStyleRule[]): string =>
  rules.map(rule => rule.cssText).join('\n')

interface ScrollbarStyles {
  rest: string
  hover: string
  scrolling: string
  scrollingProperties: string[]
}

export function scrollbarStyles(element: Element): ScrollbarStyles {
  const wasScrolling = element.hasAttribute('data-scrolling')
  element.removeAttribute('data-scrolling')
  const atRest = rulesFor(element)
  element.setAttribute('data-scrolling', '')
  const whileScrolling = rulesFor(element).filter(
    rule => !atRest.includes(rule)
  )
  if (!wasScrolling) element.removeAttribute('data-scrolling')
  return {
    rest: text(atRest.filter(rule => !isHover(rule))),
    hover: text([...atRest, ...whileScrolling].filter(isHover)),
    scrolling: text(whileScrolling.filter(rule => !isHover(rule))),
    scrollingProperties: whileScrolling.flatMap(rule => Array.from(rule.style))
  }
}

const wait = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

export function itShowsItsBarWhileScrolling(
  render: () => HTMLElement | Promise<HTMLElement>
): void {
  describe('its scroll bar', () => {
    let scroller: HTMLElement

    beforeEach(async () => {
      scroller = await render()
      jest.useFakeTimers()
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('is not marked as scrolling at rest', () => {
      wait(5000)

      expect(scroller.hasAttribute('data-scrolling')).toBe(false)
    })

    it('is marked as scrolling from the first scroll', () => {
      fireEvent.scroll(scroller)

      expect(scroller.hasAttribute('data-scrolling')).toBe(true)
    })

    it('is still marked 1.4 s after the last scroll', () => {
      fireEvent.scroll(scroller)
      wait(1400)

      expect(scroller.hasAttribute('data-scrolling')).toBe(true)
    })

    it('is no longer marked 1.5 s after the last scroll', () => {
      fireEvent.scroll(scroller)
      expect(scroller.hasAttribute('data-scrolling')).toBe(true)
      wait(1500)

      expect(scroller.hasAttribute('data-scrolling')).toBe(false)
    })

    it('counts the 1.5 s again from a scroll made during the delay', () => {
      fireEvent.scroll(scroller)
      wait(1000)
      fireEvent.scroll(scroller)
      wait(1400)
      expect(scroller.hasAttribute('data-scrolling')).toBe(true)
      wait(100)

      expect(scroller.hasAttribute('data-scrolling')).toBe(false)
    })

    it('shows again at a scroll that comes after it went', () => {
      fireEvent.scroll(scroller)
      wait(1500)
      expect(scroller.hasAttribute('data-scrolling')).toBe(false)
      fireEvent.scroll(scroller)

      expect(scroller.hasAttribute('data-scrolling')).toBe(true)
      wait(1500)
      expect(scroller.hasAttribute('data-scrolling')).toBe(false)
    })

    it('is transparent at rest and the grey of the theme while it scrolls', () => {
      const styles = scrollbarStyles(scroller)

      expect(styles.rest).toMatch(/overflow-y:\s*auto/)
      expect(styles.rest).toMatch(/scrollbar-color:\s*transparent transparent/)
      expect(styles.scrolling).toContain(`scrollbar-color: ${GREY} transparent`)
    })

    it('keeps its place at rest: the scroller reserves it', () => {
      const styles = scrollbarStyles(scroller)

      expect(styles.rest).toMatch(/overflow-y:\s*auto/)
      expect(styles.rest).toMatch(/scrollbar-gutter:\s*stable/)
      expect(styles.rest).not.toMatch(/scrollbar-width:\s*none/)
      expect(styles.rest).not.toMatch(
        /::-webkit-scrollbar\s*\{[^}]*display:\s*none/
      )
    })

    it('changes nothing but its colour while it scrolls: same width, same place', () => {
      const styles = scrollbarStyles(scroller)

      expect(styles.scrollingProperties).toContain('scrollbar-color')
      expect(
        styles.scrollingProperties.filter(
          property =>
            !['scrollbar-color', 'background', 'background-color'].includes(
              property
            )
        )
      ).toEqual([])
      const widths = [
        ...`${styles.rest}\n${styles.scrolling}`.matchAll(
          /scrollbar-width:\s*([\w-]+)/g
        )
      ].map(([, width]) => width)
      expect([...new Set(widths)]).toEqual(['thin'])
    })

    it('changes nothing under the pointer alone', () => {
      const styles = scrollbarStyles(scroller)

      expect(styles.rest).toMatch(/scrollbar-color:\s*transparent transparent/)
      expect(styles.hover).not.toMatch(/scrollbar|overflow/)
    })
  })
}
