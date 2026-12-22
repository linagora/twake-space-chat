/** @jest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { type TextSize } from '@/ui/displayPreferences'

import { TextScale } from './textScale'
import { ACCESSIBLE_THEME } from './theme'

const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)

function fontPx(element: Element | null): number {
  for (let at = element; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size !== '') return px(size)
  }
  return Number.NaN
}

function badgeAt(size: TextSize): {
  text: number
  height: number
  minWidth: number
} {
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <TextScale size={size}>
        <ul>
          <RoomRow
            name="Design team"
            unreadCount={3}
            hasMention={false}
            isSelected={false}
            onOpen={() => undefined}
            unreadLabel="3 unread messages"
          />
        </ul>
      </TextScale>
    </TwakeMuiThemeProvider>
  )
  const badge = screen.getByRole('img', { name: '3 unread messages' })
  const style = getComputedStyle(badge)
  const result = {
    text: fontPx(badge),
    height: px(style.height),
    minWidth: px(style.minWidth)
  }
  cleanup()
  return result
}

describe('the text size of the settings, on the unread count of a room', () => {
  it('draws the count larger in large text', () => {
    expect(badgeAt('large').text).toBeGreaterThan(badgeAt('normal').text)
  })

  it('draws the count smaller in small text', () => {
    expect(badgeAt('small').text).toBeLessThan(badgeAt('normal').text)
  })

  it('grows the pill with its count in large text, the count never cramped', () => {
    const normal = badgeAt('normal')
    const large = badgeAt('large')

    expect(large.height).toBeGreaterThan(normal.height)
    expect(large.minWidth).toBeGreaterThan(normal.minWidth)
  })
})
