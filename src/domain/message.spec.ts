import { normalizeMessageText } from './message'

describe('normalizeMessageText', () => {
  it('trims the text', () => {
    expect(normalizeMessageText('  hello \n')).toBe('hello')
  })

  it('refuses an empty or blank text', () => {
    expect(normalizeMessageText('')).toBe(null)
    expect(normalizeMessageText(' \n\t ')).toBe(null)
  })
})
