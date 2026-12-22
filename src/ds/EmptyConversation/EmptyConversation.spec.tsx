/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { declared, rulesForReducedTransparency } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EmptyConversation } from './EmptyConversation'
import { CenteredState } from '../CenteredState/CenteredState'
import { EmptyState } from '../EmptyState/EmptyState'

const cardOf = (text: string): HTMLElement => {
  const card = screen.getByText(text).parentElement
  if (!card) throw new Error(`no card around « ${text} »`)
  return card
}

const matches = (element: Element, selector: string): boolean => {
  try {
    return element.matches(selector)
  } catch {
    return false
  }
}

const borderLines = (element: Element): string[] =>
  Array.from(document.styleSheets)
    .flatMap(sheet => Array.from(sheet.cssRules))
    .filter(
      (rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule && matches(element, rule.selectorText)
    )
    .flatMap(rule =>
      Array.from(rule.style)
        .filter(name =>
          /^border(-(top|right|bottom|left))?(-width|-style)?$/.test(name)
        )
        .map(name => `${name}: ${rule.style.getPropertyValue(name)}`)
    )
    .filter(line => !/: (none|0|0px)$/.test(line))

const expectBorderlessCard = (card: HTMLElement): void => {
  expect(borderLines(card)).toEqual([])
  const style = getComputedStyle(card)
  expect(style.borderRadius).toBe('14px')
  expect(style.backgroundColor).toMatch(/paper/)
}

describe('the empty card', () => {
  it('a new conversation greets in a card without a border', () => {
    renderWithTheme(<EmptyConversation title="No message yet" />)

    expectBorderlessCard(cardOf('No message yet'))
  })

  it('the « Pick a conversation to start » card has no border', () => {
    renderWithTheme(
      <CenteredState
        image="/images/no-chat-selected.svg"
        text="Pick a conversation to start."
      />
    )

    expectBorderlessCard(cardOf('Pick a conversation to start.'))
  })

  it('an empty area with an illustration sits in a card without a border', () => {
    renderWithTheme(
      <EmptyState image="/images/no-chat-selected.svg" title="No contact yet" />
    )

    expectBorderlessCard(cardOf('No contact yet'))
  })
})

describe('the empty card, with reduced transparency', () => {
  it('is opaque and does not blur the wallpaper behind it', () => {
    renderWithTheme(<EmptyConversation title="No message yet" />)

    const rules = rulesForReducedTransparency(cardOf('No message yet'))
    const backgrounds = rules
      .map(rule => declared(rule, 'background-color'))
      .filter((value): value is string => value !== null)
    const blurs = rules
      .map(rule => declared(rule, 'backdrop-filter'))
      .filter((value): value is string => value !== null)

    expect(blurs.at(-1)).toBe('none')
    expect(backgrounds.at(-1)).toBeDefined()
    expect(backgrounds.at(-1)).not.toMatch(/rgba|\/\s*0?\.\d|alpha|color-mix/)
  })
})
