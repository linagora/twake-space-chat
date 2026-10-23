import {
  MAX_NAME_LENGTH,
  MAX_STATUS_LENGTH,
  isNameTooLong,
  nonBlank,
  normalizeStatus,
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
})

describe('isNameTooLong', () => {
  it('accepts 100 characters once trimmed and refuses 101', () => {
    expect(isNameTooLong(` ${'x'.repeat(MAX_NAME_LENGTH)} `)).toBe(false)
    expect(isNameTooLong('x'.repeat(MAX_NAME_LENGTH + 1))).toBe(true)
  })
})
