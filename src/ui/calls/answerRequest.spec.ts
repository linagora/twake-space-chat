import {
  answerAsked,
  askToAnswer,
  cancelAnswerRequest,
  takeAnswerRequest
} from './answerRequest'

const ME = '@me:t'

describe('a request to answer a call', () => {
  afterEach(() => {
    jest.useRealTimers()
    cancelAnswerRequest()
  })

  it('answers once, the room it names only', () => {
    askToAnswer('!a', ME)

    expect(answerAsked(ME)).toBe('!a')
    expect(takeAnswerRequest('!b', ME)).toBe(false)
    expect(takeAnswerRequest('!a', ME)).toBe(true)
    expect(takeAnswerRequest('!a', ME)).toBe(false)
    expect(answerAsked(ME)).toBeNull()
  })

  it('belongs to the account clicked: another one may share the room', () => {
    askToAnswer('!a', ME)

    expect(answerAsked('@other:t')).toBeNull()
    expect(takeAnswerRequest('!a', '@other:t')).toBe(false)
    expect(takeAnswerRequest('!a', ME)).toBe(true)
  })

  it('lapses with the longest ring: a later ring is another call', () => {
    jest.useFakeTimers()
    askToAnswer('!a', ME)
    jest.advanceTimersByTime(119_999)
    expect(answerAsked(ME)).toBe('!a')
    jest.advanceTimersByTime(1)

    expect(answerAsked(ME)).toBeNull()
    expect(takeAnswerRequest('!a', ME)).toBe(false)
  })

  it('can be given up', () => {
    askToAnswer('!a', ME)
    cancelAnswerRequest()

    expect(answerAsked(ME)).toBeNull()
  })
})
