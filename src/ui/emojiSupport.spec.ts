import {
  detectNewestEmojiVersion,
  drawsFlags,
  type Drawing
} from './emojiSupport'

function contextOf(
  readback: (drawn: string) => number[],
  width: (text: string) => number = () => 24
): Drawing {
  let drawn = ''
  return {
    font: '',
    textBaseline: 'alphabetic',
    clearRect: () => undefined,
    fillText: text => {
      drawn = text
    },
    getImageData: () =>
      ({ data: new Uint8ClampedArray(readback(drawn)) }) as ImageData,
    measureText: text => ({ width: width(text) }) as TextMetrics
  }
}

describe('detectNewestEmojiVersion', () => {
  it('hides nothing when the readback is blank', () => {
    expect(detectNewestEmojiVersion(contextOf(() => [0, 0, 0, 0]))).toBe(
      Infinity
    )
  })

  it('hides nothing without a canvas context', () => {
    expect(detectNewestEmojiVersion(null)).toBe(Infinity)
  })

  it('stops at the first sample drawn as a box', () => {
    // Emoji 11 and 12 have a colour; 13 and the unassigned point are the box
    const context = contextOf(drawn =>
      ['🥰', '🥱'].includes(drawn) ? [250, 200, 40, 255] : [0, 0, 0, 255]
    )
    expect(detectNewestEmojiVersion(context)).toBe(12)
  })
})

describe('drawsFlags (D514)', () => {
  const letters = (text: string): number => 18 * Array.from(text).length

  it('says no when a flag is as wide as its two letters (Windows)', () => {
    expect(drawsFlags(contextOf(() => [], letters))).toBe(false)
  })

  it('says yes when a flag is one glyph', () => {
    expect(
      drawsFlags(
        contextOf(
          () => [],
          () => 24
        )
      )
    ).toBe(true)
  })

  it('hides nothing without a canvas context', () => {
    expect(drawsFlags(null)).toBe(true)
  })
})
