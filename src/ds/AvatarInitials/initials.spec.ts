import { getInitials } from './initials'

describe('getInitials', () => {
  it('takes the first and last words of a name', () => {
    expect(getInitials('Alice Martin')).toBe('AM')
  })

  it('keeps an emoji whole and skips it for a letter', () => {
    expect(getInitials('Team lunch 🍕')).toBe('TL')
    expect(getInitials('🍕 party')).toBe('PA')
    expect(getInitials('👩‍👩‍👧')).toBe('👩‍👩‍👧')
  })

  it('reads a Matrix id without its « @ » and server', () => {
    expect(getInitials('@john.doe:localhost')).toBe('JD')
    expect(getInitials('@alice:localhost')).toBe('AL')
  })

  it('gives two letters of a single word', () => {
    expect(getInitials('general')).toBe('GE')
    expect(getInitials('')).toBe('')
  })
})
