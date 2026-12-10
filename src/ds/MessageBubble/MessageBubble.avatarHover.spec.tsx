/** @jest-environment jsdom */
// Clément, 2026-11-25: on hover, the initials of the avatar of an author got
// underlined. The round avatar is the target as a whole: nothing of it is
// ever underlined. The name keeps its own hover for now (a new design of it
// is coming), so this spec says nothing of the name.
//
// jsdom applies no `:hover` and no media query, so the spec reads the rules
// of the page: no rule under `:hover` that reaches the avatar button, or the
// initials inside it, may draw a line under the text.
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble } from './MessageBubble'

/** Every style rule of the page, inside media rules too. */
function styleRules(): CSSStyleRule[] {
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

/** The selectors of a hover rule that reach the element, `:hover` dropped. */
const reaches = (rule: CSSStyleRule, elements: Element[]): boolean =>
  rule.selectorText.split(',').some(selector => {
    if (!selector.includes(':hover')) return false
    const atRest = selector.replace(/:hover/g, '').trim()
    return elements.some(element => {
      try {
        return element.matches(atRest)
      } catch {
        return false
      }
    })
  })

/** The hover rules that would underline the element or what it holds. */
function underlinesOnHover(element: Element): string[] {
  const reached = [element, ...element.querySelectorAll('*')]
  return (
    styleRules()
      .filter(rule => reaches(rule, reached))
      // Read from the text of the declarations: jsdom leaves the
      // `textDecoration` of a rule empty
      .filter(rule => /text-decoration[\w-]*:[^;]*underline/.test(rule.cssText))
      .map(rule => rule.cssText)
  )
}

/** The round avatar: the button the pointer alone uses (the name is the
 * one of the keyboard and of screen readers). */
const avatarButton = (): HTMLElement => {
  const avatar = screen
    .getAllByTestId('message-author')
    .find(button => button.getAttribute('aria-hidden') === 'true')
  if (!avatar) throw new Error('no avatar button')
  return avatar
}

describe('MessageBubble, the avatar of the author on hover', () => {
  it('never underlines the initials of the avatar', () => {
    renderWithTheme(
      <MessageBubble
        isOwn={false}
        author="Alice Martin"
        content="hello"
        time="10:31"
        isFirstOfGroup
        isLastOfGroup
        onAuthorClick={() => undefined}
      />
    )

    expect(underlinesOnHover(avatarButton())).toEqual([])
  })

  it('never underlines the avatar of a direct message either, where no name shows', () => {
    renderWithTheme(
      <MessageBubble
        isOwn={false}
        author="Alice Martin"
        content="hello"
        time="10:31"
        isFirstOfGroup
        isLastOfGroup
        isHideAuthor
        onAuthorClick={() => undefined}
      />
    )

    expect(underlinesOnHover(avatarButton())).toEqual([])
  })
})
