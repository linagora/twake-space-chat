/** @jest-environment jsdom */
// Clément, 2026-11-25: a mention of the reader themself stands out, as in
// Discord: drawn in orange / yellow (the `warning` palette of the theme),
// where a mention of anyone else keeps the blue pill. The bubble learns who
// the reader is from its caller.
import { cleanup, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RichText, type RichTextProps } from './RichText'

const ME = '@me:twake.app'
const BOB = '@bob:twake.app'

// Stands for the parser of the app: matrix.to, ids decoded
const parseLink: NonNullable<RichTextProps['parseLink']> = href => {
  const match = /^https:\/\/matrix\.to\/#\/([^/?]+)/.exec(href)
  const id = decodeURIComponent(match?.[1] ?? '')
  return id.startsWith('@') ? { kind: 'user', userId: id } : null
}

const link = (userId: string, text: string): string =>
  `<a href="https://matrix.to/#/${encodeURIComponent(userId)}">${text}</a>`

const HTML = `Hi ${link(ME, 'me')} and ${link(BOB, 'bob')}`

const renderMentions = (props: Partial<RichTextProps> = {}): void => {
  renderWithTheme(
    <RichText
      html={HTML}
      text="Hi me and bob"
      parseLink={parseLink}
      {...props}
    />
  )
}

const colourOf = (name: string): string =>
  getComputedStyle(screen.getByRole('link', { name })).color

/** The hue of a CSS colour (#rgb, #rrggbb or rgb()), in degrees. */
function hueOf(colour: string): number {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour)?.[1]
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(colour)
  let channels: number[]
  if (hex) {
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map(c => c + c)
            .join('')
        : hex
    channels = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16))
  } else if (rgb) {
    channels = [rgb[1], rgb[2], rgb[3]].map(Number)
  } else {
    throw new Error(`not a colour this spec reads: « ${colour} »`)
  }
  const [r, g, b] = channels.map(c => c / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return NaN
  const d = max - min
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

describe('RichText, a mention of the reader', () => {
  it('draws a mention of the reader in another colour than one of another person', () => {
    renderMentions({ ownUserId: ME })

    expect(colourOf('me')).not.toBe('')
    expect(colourOf('me')).not.toBe(colourOf('bob'))
  })

  it('draws it in orange or yellow, the blue staying for the others', () => {
    renderMentions({ ownUserId: ME })

    const own = hueOf(colourOf('me'))
    // Orange to yellow: from about 20° to 60° of the colour wheel
    expect(own).toBeGreaterThanOrEqual(15)
    expect(own).toBeLessThanOrEqual(60)
    // The blue of the others: 180° to 260°
    const other = hueOf(colourOf('bob'))
    expect(other).toBeGreaterThanOrEqual(180)
    expect(other).toBeLessThanOrEqual(260)
  })

  // The dark theme is not read here: MUI writes its rules under
  // `*:where([data-theme="dark"]) &`, which jsdom does not cascade. The e2e
  // (own-mention.e2e.ts) reads both themes in the browser.

  it('keeps the other person as they were drawn before', () => {
    renderMentions({ ownUserId: ME })
    const withReader = colourOf('bob')
    cleanup()

    renderMentions()

    expect(colourOf('bob')).toBe(withReader)
  })

  it('stays a pill that opens the profile, under the name the reader gave', () => {
    const onUserLinkClick = jest.fn()
    renderMentions({
      ownUserId: ME,
      onUserLinkClick,
      personName: userId => (userId === ME ? 'Myself' : undefined)
    })

    const own = screen.getByRole('link', { name: 'Myself' })
    expect(own.hasAttribute('data-mention')).toBe(true)
    expect(own).not.toBe(screen.getByRole('link', { name: 'bob' }))
    expect(getComputedStyle(own).color).not.toBe(colourOf('bob'))
    fireEvent.click(own)
    expect(onUserLinkClick).toHaveBeenCalledWith(ME)
  })

  it('takes only the exact id of the reader for theirs', () => {
    renderWithTheme(
      <RichText
        html={`${link('@me:twake.app.evil', 'near')} ${link(BOB, 'bob')}`}
        text="near bob"
        parseLink={parseLink}
        ownUserId={ME}
      />
    )

    expect(colourOf('near')).toBe(colourOf('bob'))
  })

  it('draws every mention alike while the reader is not known', () => {
    renderMentions()

    expect(colourOf('me')).toBe(colourOf('bob'))
  })
})
