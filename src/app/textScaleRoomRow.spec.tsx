/** @jest-environment jsdom */
// Emil skills audit (break-ui report E #18, design report C line 43), asked
// by Clément, 2026-11-09: the unread count of a room, and the pill around
// it, grow and shrink with the text size of the settings (D261), as the
// rest of the row does (D632).
import { cleanup, render, screen } from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { type TextSize } from '@/ui/displayPreferences'

import { TextScale } from './textScale'
import { ACCESSIBLE_THEME } from './theme'

/** A length of CSS in px: rem as 16 px. */
const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)

/** The size the text is drawn at: the first one set on it or above, in px. */
function fontPx(element: Element | null): number {
  for (let at = element; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size !== '') return px(size)
  }
  return Number.NaN
}

/** The unread count of a row at a text size of the settings, in px. */
function badgeAt(size: TextSize): {
  text: number
  height: number
  minWidth: number
} {
  // The theme of the app, scaled as main.tsx does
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
