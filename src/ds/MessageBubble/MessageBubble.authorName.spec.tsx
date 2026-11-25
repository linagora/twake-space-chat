/** @jest-environment jsdom */
// Clément, 2026-11-25 (choice 2-A of the mockup « Liens et pseudos »): the
// name of the author in a bubble is never underlined on hover, it takes the
// blue of the app instead. The round avatar is in
// MessageBubble.avatarHover.spec.tsx.
//
// jsdom applies no `:hover` and no media query: the spec reads the rules of
// the page that reach the name under `:hover`.
import { screen } from '@testing-library/react'

import { hoverRules, isBlue, underlining } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble } from './MessageBubble'

const renderBubble = (): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice Martin"
      authorLabel="Open the profile of Alice Martin"
      content="hello"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
      onAuthorClick={() => undefined}
    />
  )
}

/** The button of the name: the one the keyboard and screen readers reach. */
const nameButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Open the profile of Alice Martin' })

describe('MessageBubble, the name of the author on hover', () => {
  it('is never underlined', () => {
    renderBubble()

    expect(underlining(hoverRules(nameButton()))).toEqual([])
  })

  it('is drawn in the blue of the app', () => {
    renderBubble()

    const name = screen.getByText('Alice Martin')
    // The colour a hover rule gives the name, or the one it keeps from rest
    const onHover = hoverRules(nameButton())
      .map(rule => rule.style.color)
      .filter(Boolean)
    const colours = onHover.length ? onHover : [getComputedStyle(name).color]
    for (const value of colours)
      expect({ value, isBlue: isBlue(value) }).toEqual({ value, isBlue: true })
  })
})
