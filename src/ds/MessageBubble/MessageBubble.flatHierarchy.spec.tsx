/** @jest-environment jsdom */
// Designer request (2026-12-10), « All on the left » only (`isAllLeft`, a
// flat row); the bubbles stay as they are:
// 1. the name of the author in the header has the font size and the line
//    height of the message text, and stays at weight 600;
// 2. the avatar column and the content column are 16 px apart;
// 3. the time in the header is in `text.secondary`, not `text.disabled`;
// 4. the name and the time stand on one baseline.
import { screen, within } from '@testing-library/react'

import { useTheme } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { flatContentEdge, ROW_PADDING_PX } from './FlatRow'
import {
  AVATAR_SIZE,
  MessageBubble,
  type MessageBubbleProps
} from './MessageBubble'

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

/** The text colours of the theme the app renders with, read where it renders. */
function themeColours(): { secondary: string; disabled: string } {
  let read = { secondary: '', disabled: '' }
  function ReadTheme(): null {
    const text = useTheme().vars.palette.text
    read = { secondary: text.secondary, disabled: text.disabled }
    return null
  }
  renderWithTheme(<ReadTheme />)
  return read
}

const header = (): HTMLElement => screen.getByTestId('message-header')

describe('flat row: the name as large as the text', () => {
  it('has the font size and line height of the message text', () => {
    render()
    const name = getComputedStyle(screen.getByText('Alice Martin'))
    const text = getComputedStyle(screen.getByText('hello flat'))
    expect(name.fontSize).toBe(text.fontSize)
    expect(name.lineHeight).toBe(text.lineHeight)
  })

  it('stays bold (600)', () => {
    render()
    expect(getComputedStyle(screen.getByText('Alice Martin')).fontWeight).toBe(
      '600'
    )
  })

  it('keeps its small size in a bubble (guard)', () => {
    render({ isAllLeft: false })
    const name = getComputedStyle(screen.getByText('Alice Martin'))
    const text = getComputedStyle(screen.getByText('hello flat'))
    expect(name.fontSize).not.toBe(text.fontSize)
  })
})

describe('flat row: 16 px between the avatar and the content', () => {
  it('puts the content edge at the row padding, the avatar and 16 px', () => {
    expect(flatContentEdge(AVATAR_SIZE)).toBe(ROW_PADDING_PX + AVATAR_SIZE + 16)
  })

  it('spaces the avatar column and the content column by 16 px', () => {
    render()
    // header < content column < frame of the row
    const frame = header().parentElement?.parentElement
    if (!frame) throw new Error('the row has no frame')
    expect(getComputedStyle(frame).gap).toBe('16px')
  })
})

describe('flat row: the time of the header', () => {
  it('is in the secondary text colour of the theme, not the disabled one', () => {
    const { secondary, disabled } = themeColours()
    render()
    const time = getComputedStyle(within(header()).getByText('10:31')).color
    expect(secondary).not.toBe('')
    expect(time).toBe(secondary)
    expect(time).not.toBe(disabled)
  })

  it('stays in the disabled text colour in a bubble (guard)', () => {
    const { disabled } = themeColours()
    render({ isAllLeft: false })
    expect(getComputedStyle(screen.getByText('10:31')).color).toBe(disabled)
  })
})

describe('flat row: the name and the time on one baseline', () => {
  it('aligns the items of the header on their baseline', () => {
    render()
    expect(getComputedStyle(header()).alignItems).toBe('baseline')
  })
})
