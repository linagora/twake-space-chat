import { readDeclinedCalls, withDeclinedCall } from './declinedCalls'

describe('the declined calls', () => {
  it('keeps what a client wrote only when it is a time', () => {
    expect(readDeclinedCalls({ '!a': 5, '!b': 'x', '!c': null })).toEqual({
      '!a': 5
    })
    expect(readDeclinedCalls('junk')).toEqual({})
  })

  it('holds the last time per room', () => {
    expect(withDeclinedCall({ '!a': 1 }, '!a', 2)).toEqual({ '!a': 2 })
  })

  it('stays bounded: the oldest go first', () => {
    const many = Object.fromEntries(
      Array.from({ length: 50 }, (_, index) => [`!${String(index)}`, index])
    )
    const next = withDeclinedCall(many, '!new', 100)
    expect(Object.keys(next)).toHaveLength(50)
    expect(next['!0']).toBeUndefined()
    expect(next['!new']).toBe(100)
  })
})
