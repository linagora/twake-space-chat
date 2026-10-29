import {
  readDismissedQuestions,
  withDismissedQuestion
} from './dismissedQuestions'

describe('the dismissed questions', () => {
  it('reads only ids with a time, whatever was written', () => {
    expect(readDismissedQuestions({ a: 5, b: 'x', c: null })).toEqual({ a: 5 })
    expect(readDismissedQuestions('junk')).toEqual({})
  })

  it('adds one and drops the expired ones', () => {
    expect(
      withDismissedQuestion({ old: 10, live: 200 }, 'new', 300, 100)
    ).toEqual({ live: 200, new: 300 })
  })

  it('keeps the one just closed even if it expired, and at most 50', () => {
    const many = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`q${String(i)}`, 1000 + i])
    )
    const next = withDismissedQuestion(many, 'last', 50, 100)
    expect(Object.keys(next)).toHaveLength(50)
    expect(next).toHaveProperty('last')
    expect(next).not.toHaveProperty('q0')
  })
})
