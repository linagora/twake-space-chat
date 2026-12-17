/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble } from './MessageBubble'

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
