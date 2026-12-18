/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { useTheme } from '@linagora/twake-mui'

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
    const onHover = hoverRules(nameButton())
      .map(rule => rule.style.color)
      .filter(Boolean)
    const colours = onHover.length ? onHover : [getComputedStyle(name).color]
    for (const value of colours)
      expect({ value, isBlue: isBlue(value) }).toEqual({ value, isBlue: true })
  })

  it('takes a stronger blue than at rest: primary.dark, not primary.main', () => {
    let primary = { main: '', dark: '' }
    function ReadTheme(): null {
      const theme = useTheme()
      primary = {
        main: theme.vars.palette.primary.main,
        dark: theme.vars.palette.primary.dark
      }
      return null
    }
    renderWithTheme(<ReadTheme />)
    renderBubble()

    expect(getComputedStyle(screen.getByText('Alice Martin')).color).toBe(
      primary.main
    )
    const onHover = hoverRules(nameButton())
      .map(rule => rule.style.color)
      .filter(Boolean)
    expect(onHover).toContain(primary.dark)
    expect(onHover).not.toContain(primary.main)
  })

  it('leaves the colour of the round avatar as it is', () => {
    renderBubble()

    const avatar = screen
      .getAllByTestId('message-author')
      .find(button => button.getAttribute('aria-hidden') === 'true')
    if (!avatar) throw new Error('no avatar button')
    const colours = hoverRules(avatar)
      .map(rule => rule.style.color)
      .filter(Boolean)
    expect(colours).toEqual([])
  })
})
