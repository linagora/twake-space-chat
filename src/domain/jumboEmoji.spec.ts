import { countJumboEmoji } from './jumboEmoji'

describe('countJumboEmoji', () => {
  it('counts 1 to 3 emoji, spaces allowed', () => {
    expect(countJumboEmoji('😀')).toBe(1)
    expect(countJumboEmoji(' 😀  🎉 ')).toBe(2)
    expect(countJumboEmoji('😀🎉👍')).toBe(3)
  })

  it('counts a skin tone, a ZWJ sequence, a flag and a keycap as one', () => {
    expect(countJumboEmoji('👍🏽')).toBe(1)
    expect(countJumboEmoji('👨‍👩‍👧‍👦')).toBe(1)
    expect(countJumboEmoji('🇫🇷🇩🇪')).toBe(2)
    expect(countJumboEmoji('1️⃣')).toBe(1)
    expect(countJumboEmoji('❤️')).toBe(1)
  })

  it('refuses text, digits, 4 emoji or none', () => {
    expect(countJumboEmoji('')).toBe(0)
    expect(countJumboEmoji('   ')).toBe(0)
    expect(countJumboEmoji('hi 😀')).toBe(0)
    expect(countJumboEmoji('1')).toBe(0)
    expect(countJumboEmoji('😀😀😀😀')).toBe(0)
  })
})
