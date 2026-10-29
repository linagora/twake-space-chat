import { isJumboEmoji } from './jumboEmoji'

describe('isJumboEmoji', () => {
  it('accepts one emoji, spaces allowed', () => {
    expect(isJumboEmoji('😀')).toBe(true)
    expect(isJumboEmoji('  🎉 ')).toBe(true)
  })

  it('counts a skin tone, a ZWJ sequence, a flag and a keycap as one', () => {
    expect(isJumboEmoji('👍🏽')).toBe(true)
    expect(isJumboEmoji('👨‍👩‍👧‍👦')).toBe(true)
    expect(isJumboEmoji('🇫🇷')).toBe(true)
    expect(isJumboEmoji('1️⃣')).toBe(true)
    expect(isJumboEmoji('❤️')).toBe(true)
  })

  it('refuses several emoji, text, digits or nothing', () => {
    expect(isJumboEmoji('😈😈😈')).toBe(false)
    expect(isJumboEmoji('😀 🎉')).toBe(false)
    expect(isJumboEmoji('🇫🇷🇩🇪')).toBe(false)
    expect(isJumboEmoji('')).toBe(false)
    expect(isJumboEmoji('   ')).toBe(false)
    expect(isJumboEmoji('hi 😀')).toBe(false)
    expect(isJumboEmoji('1')).toBe(false)
  })
})
