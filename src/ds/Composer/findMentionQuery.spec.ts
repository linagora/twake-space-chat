import { findMentionQuery } from './findMentionQuery'

describe('findMentionQuery', () => {
  it('finds the word after « @ » up to the caret', () => {
    expect(findMentionQuery('hi @pie', 7)).toEqual({ start: 3, query: 'pie' })
    expect(findMentionQuery('@', 1)).toEqual({ start: 0, query: '' })
  })

  it('looks only before the caret', () => {
    expect(findMentionQuery('hi @pierre later', 6)).toEqual({
      start: 3,
      query: 'pi'
    })
  })

  it('keeps the « @ » of a Matrix id typed after the trigger', () => {
    expect(findMentionQuery('@@bob:localhost', 15)).toEqual({
      start: 0,
      query: '@bob:localhost'
    })
    expect(findMentionQuery('@@@bob', 6)).toBe(null)
  })

  it('ignores an e-mail address and a finished word', () => {
    expect(findMentionQuery('mail me@twake.app', 17)).toBe(null)
    expect(findMentionQuery('@pierre done', 12)).toBe(null)
  })
})
