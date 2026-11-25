/** @jest-environment jsdom */
// Need (Clément, 2026-11-25): « N comments », on the thread row under a root
// message, follows the text size of the settings (D261) and is drawn 2 px
// under the body of a message (15 px): 13 px on an 18 px line at the normal
// size, the size of the reaction chips, and scaled with the rest of the text.
import { cleanup, render, screen, within } from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'
import { type TextSize } from '@/ui/displayPreferences'

import { TextScale } from './textScale'
import { ACCESSIBLE_THEME } from './theme'

/** A length of CSS in px: rem as 16 px. */
const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)

/** « 3 comments » at a text size of the settings: its size and line, in px. */
function countAt(size: TextSize): { text: number; line: number } {
  // The theme of the app, scaled as main.tsx does
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <TextScale size={size}>
        <ThreadCard
          countLabel="3 comments"
          avatars={[]}
          isUnread={false}
          onClick={() => undefined}
        />
      </TextScale>
    </TwakeMuiThemeProvider>
  )
  const row = screen.getByRole('button', { name: '3 comments' })
  const style = getComputedStyle(within(row).getByText('3 comments'))
  const result = { text: px(style.fontSize), line: px(style.lineHeight) }
  cleanup()
  return result
}

describe('the text size of the settings, on « N comments » of a thread row', () => {
  it('writes the count in 13 px on an 18 px line at the normal size, 2 px under the body', () => {
    const normal = countAt('normal')

    expect(normal.text).toBeCloseTo(13)
    expect(normal.line).toBeCloseTo(18)
  })

  it('draws the count larger in large text, as the rest of the text', () => {
    const large = countAt('large')

    expect(large.text).toBeCloseTo(13 * 1.15)
    expect(large.line).toBeCloseTo(18 * 1.15)
  })

  it('draws the count smaller in small text, as the rest of the text', () => {
    const small = countAt('small')

    expect(small.text).toBeCloseTo(13 * 0.9)
    expect(small.line).toBeCloseTo(18 * 0.9)
  })
})
