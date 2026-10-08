import { MAX_STATUS_LENGTH, nonBlank, normalizeStatus } from './text'

describe('nonBlank', () => {
  it('trims the text', () => {
    expect(nonBlank('  hello \n')).toBe('hello')
  })

  it('refuses an empty or blank text', () => {
    expect(nonBlank('')).toBe(null)
    expect(nonBlank(' \n\t ')).toBe(null)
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
