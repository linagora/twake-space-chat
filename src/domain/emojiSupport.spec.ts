import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import {
  hasColour,
  isDrawn,
  isEmojiDrawable,
  newestDrawnVersion
} from './emojiSupport'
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

  it('keeps an old emoji whose skin tones came later (Dxxx)', () => {
    expect(isEmojiDrawable('🤝', 12)).toBe(true) // Emoji 3, tones 14
    expect(isEmojiDrawable('💏', 12)).toBe(true) // Emoji 2, tones 13.1
    expect(isEmojiDrawable('👫', 11)).toBe(true) // Emoji 2, tones 12
    expect(isEmojiDrawable('🧑‍🤝‍🧑', 11)).toBe(false) // Emoji 12
    expect(isEmojiDrawable('🧑‍🤝‍🧑', 12)).toBe(true)
  })

  it('hides the flags of a device that draws them as letters (Dxxx)', () => {
    expect(isEmojiDrawable('🇫🇷', Infinity, false)).toBe(false)
    expect(isEmojiDrawable('🏴‍☠️', Infinity, false)).toBe(true)
    expect(isEmojiDrawable('🇫🇷', Infinity, true)).toBe(true)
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
    expect(newestDrawnVersion(sample => sample === '🥰')).toBe(11)
  })

  it('shows everything when even the oldest sample is not seen', () => {
    expect(newestDrawnVersion(() => false)).toBe(Infinity)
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

describe('isDrawn', () => {
  const box = [0, 0, 0, 255, 0, 0, 0, 255]

  it('keeps a monochrome glyph that is no box, hides the box', () => {
    expect(isDrawn(box, box)).toBe(false)
    expect(isDrawn([0, 0, 0, 255, 9, 9, 9, 0], box)).toBe(true)
    expect(isDrawn([0, 0, 0, 0, 0, 0, 0, 0], box)).toBe(false) // nothing drawn
    expect(isDrawn([250, 200, 40, 255, 0, 0, 0, 0], box)).toBe(true)
  })
})

describe('emojiVersions.json', () => {
  const script = join(__dirname, '../../scripts/gen-emoji-versions.mjs')

  it('matches the installed emojibase-data (node scripts/gen-emoji-versions.mjs)', () => {
    const fresh = execFileSync(process.execPath, [script, '--stdout'], {
      encoding: 'utf8'
    })
    expect(table).toEqual(JSON.parse(fresh))
  })

  it('has one single code point sample per version (no FE0F: an emoji by default)', () => {
    for (const sample of Object.values(table.samples)) {
      expect(Array.from(sample)).toHaveLength(1)
    }
  })
})
