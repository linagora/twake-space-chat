import {
  MAX_NAME_LENGTH,
  MAX_STATUS_LENGTH,
  isNameTooLong,
  nonBlank,
  normalizeStatus,
  splitStatusEmoji,
  stripBidi
} from './text'

describe('nonBlank', () => {
  it('trims the text', () => {
    expect(nonBlank('  hello \n')).toBe('hello')
  })

  it('refuses an empty or blank text', () => {
    expect(nonBlank('')).toBe(null)
    expect(nonBlank(' \n\t ')).toBe(null)
  })
})

describe('stripBidi', () => {
  it('removes U+202A-202E and U+2066-2069 only', () => {
    expect(stripBidi('a‪b‮c⁦d⁩e')).toBe('abcde')
    expect(stripBidi('Zoë ‏ ok')).toBe('Zoë ‏ ok')
  })
})

describe('normalizeStatus', () => {
  it('trims, cuts to one line and clears a blank status', () => {
    expect(normalizeStatus('  Away ')).toBe('Away')
    expect(normalizeStatus('x'.repeat(MAX_STATUS_LENGTH + 10))).toBe(
      'x'.repeat(MAX_STATUS_LENGTH)
    )
    expect(normalizeStatus('   ')).toBe(null)
    expect(normalizeStatus(null)).toBe(null)
  })

  // Bob, 2026-11-09: a status of 100 characters overflowed « Contact info »;
  // decision: 60 at most
  it('cuts a status to 60 characters', () => {
    expect(MAX_STATUS_LENGTH).toBe(60)
    expect(normalizeStatus('M'.repeat(70))).toBe('M'.repeat(60))
  })
})

describe('isNameTooLong', () => {
  it('accepts 100 characters once trimmed and refuses 101', () => {
    expect(isNameTooLong(` ${'x'.repeat(MAX_NAME_LENGTH)} `)).toBe(false)
    expect(isNameTooLong('x'.repeat(MAX_NAME_LENGTH + 1))).toBe(true)
  })
})

describe('splitStatusEmoji, the emoji a status starts with', () => {
  it('splits a leading emoji and the space after it', () => {
    expect(splitStatusEmoji('🏖️ En vacances')).toEqual({
      emoji: '🏖️',
      text: 'En vacances'
    })
    expect(splitStatusEmoji('😀 Hello')).toEqual({
      emoji: '😀',
      text: 'Hello'
    })
  })

  it('keeps a joined sequence, a flag and a keycap whole', () => {
    expect(splitStatusEmoji('👩‍💻 Coding').emoji).toBe('👩‍💻')
    expect(splitStatusEmoji('🇫🇷 Paris')).toEqual({
      emoji: '🇫🇷',
      text: 'Paris'
    })
    expect(splitStatusEmoji('1️⃣ First').emoji).toBe('1️⃣')
  })

  it('has no emoji when the status does not start with one', () => {
    expect(splitStatusEmoji('En vacances')).toEqual({
      emoji: null,
      text: 'En vacances'
    })
    expect(splitStatusEmoji('Off 🏖️')).toEqual({ emoji: null, text: 'Off 🏖️' })
    expect(splitStatusEmoji('')).toEqual({ emoji: null, text: '' })
  })

  it('does not take a digit or a symbol of the text for an emoji', () => {
    expect(splitStatusEmoji('1 truc')).toEqual({ emoji: null, text: '1 truc' })
    expect(splitStatusEmoji('#1 fan')).toEqual({ emoji: null, text: '#1 fan' })
  })

  it('leaves an empty text for an emoji alone', () => {
    expect(splitStatusEmoji('🏖️')).toEqual({ emoji: '🏖️', text: '' })
  })
})
