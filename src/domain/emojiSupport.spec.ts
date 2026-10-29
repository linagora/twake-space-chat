import { execFileSync } from 'node:child_process'

import { hasColour, isEmojiDrawable, newestDrawnVersion } from './emojiSupport'
import table from './emojiVersions.json'

describe('isEmojiDrawable', () => {
  it('hides the emojis newer than the device, skin tones and FE0F aside', () => {
    expect(isEmojiDrawable('🥱', 11)).toBe(false) // Emoji 12
    expect(isEmojiDrawable('🥱', 12)).toBe(true)
    expect(isEmojiDrawable('👍', 0)).toBe(true) // Emoji 0.6
    expect(isEmojiDrawable('🫶🏽', 13)).toBe(false) // Emoji 14, with a skin tone
    expect(isEmojiDrawable('🏃‍➡️', 15)).toBe(false) // Emoji 15.1 (ZWJ, FE0F)
    expect(isEmojiDrawable('🏃‍➡', 15)).toBe(false)
  })

  it('draws the N.1 sequences once N + 1 is drawn', () => {
    expect(isEmojiDrawable('😶‍🌫️', 13)).toBe(false) // Emoji 13.1
    expect(isEmojiDrawable('😶‍🌫️', 14)).toBe(true)
  })
})

describe('newestDrawnVersion', () => {
  it('stops at the first sample that is not drawn', () => {
    expect(
      newestDrawnVersion(sample => sample === '🥰' || sample === '🥱')
    ).toBe(12)
    expect(newestDrawnVersion(() => false)).toBe(0)
  })
})

describe('hasColour', () => {
  const pixel = (r: number, g: number, b: number, a = 255): number[] => [
    r,
    g,
    b,
    a
  ]

  it('tells a grey box from a coloured emoji', () => {
    expect(hasColour([...pixel(0, 0, 0), ...pixel(90, 90, 90)])).toBe(false)
    expect(hasColour([...pixel(0, 0, 0), ...pixel(250, 200, 40)])).toBe(true)
  })

  it('ignores the transparent pixels', () => {
    expect(hasColour(pixel(250, 0, 0, 0))).toBe(false)
  })
})

describe('emojiVersions.json', () => {
  it('matches the installed emojibase-data (node scripts/gen-emoji-versions.mjs)', () => {
    const fresh = execFileSync(
      process.execPath,
      ['scripts/gen-emoji-versions.mjs', '--stdout'],
      { encoding: 'utf8' }
    )
    expect(table).toEqual(JSON.parse(fresh))
  })
})
