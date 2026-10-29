import { detectNewestEmojiVersion, type Drawing } from './emojiSupport'

function contextOf(readback: (drawn: string) => number[]): Drawing {
  let drawn = ''
  return {
    font: '',
    textBaseline: 'alphabetic',
    clearRect: () => undefined,
    fillText: text => {
      drawn = text
    },
    getImageData: () =>
      ({ data: new Uint8ClampedArray(readback(drawn)) }) as ImageData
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
