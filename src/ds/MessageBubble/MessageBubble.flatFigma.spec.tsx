/** @jest-environment jsdom */
// Figma « left alignment » (Clément, 2026-12-09), « All on the left » only
// (`isAllLeft`, a flat row); the bubbles stay as they are:
// 1. the name of the author in the header is bold (600) and in the text
//    colour of the theme, not the blue;
// 4. a following message of a group has no time anywhere in its row (none in
//    the avatar column on hover); the first message keeps its time in the
//    header.
import { screen, within } from '@testing-library/react'

import { useTheme } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const render = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      isAllLeft
      author="Alice Martin"
      content="hello flat"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
      {...props}
    />
  )
}

/** The colours of the theme the app renders with, read where it renders. */
function themeColours(): { text: string; primary: string } {
  let read = { text: '', primary: '' }
  function ReadTheme(): null {
    const palette = useTheme().vars.palette
    read = { text: palette.text.primary, primary: palette.primary.main }
    return null
  }
  renderWithTheme(<ReadTheme />)
  return read
}

describe('flat row: the name of the author (Figma)', () => {
  it('is bold', () => {
    render()
    expect(getComputedStyle(screen.getByText('Alice Martin')).fontWeight).toBe(
      '600'
    )
  })

  it('is in the text colour of the theme, not the blue of the app', () => {
    const { text, primary } = themeColours()
    render()
    const colour = getComputedStyle(screen.getByText('Alice Martin')).color
    expect(colour).toBe(text)
    expect(colour).not.toBe(primary)
  })

  it('stays medium weight and blue in a bubble (guard)', () => {
    const { primary } = themeColours()
    render({ isAllLeft: false })
    const style = getComputedStyle(screen.getByText('Alice Martin'))
    expect(style.fontWeight).toBe('500')
    expect(style.color).toBe(primary)
  })
})

describe('flat row: the time of a group (Figma)', () => {
  it('gives a following message no time at all, not even for the hover', () => {
    render({ isFirstOfGroup: false, time: '10:32' })
    expect(screen.queryByTestId('message-time')).toBeNull()
    expect(screen.queryByText('10:32')).toBeNull()
  })

  it('keeps the time of the first message in its header', () => {
    render({ time: '10:31' })
    expect(
      within(screen.getByTestId('message-header')).getByText('10:31')
    ).toBeTruthy()
  })

  it('still shows its time in a bubble (guard)', () => {
    render({ isAllLeft: false, isFirstOfGroup: false, time: '10:32' })
    expect(screen.getByText('10:32')).toBeTruthy()
  })
})
