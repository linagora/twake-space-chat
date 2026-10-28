import {
  MAX_POLL_TEXT_LENGTH,
  pressAnswer,
  readNewPoll,
  tallyPoll,
  type PollResponse
} from './poll'

const POLL = {
  answers: [
    { id: 'tea', text: 'Tea' },
    { id: 'coffee', text: 'Coffee' }
  ],
  maxSelections: 1
}

const vote = (
  senderId: string,
  answerIds: string[],
  sentAt: number
): PollResponse => ({ senderId, answerIds, sentAt })

describe('tallyPoll', () => {
  it('counts the last answer of each person', () => {
    const tally = tallyPoll(
      POLL,
      [
        vote('@bob', ['coffee'], 2),
        vote('@alice', ['tea'], 1),
        vote('@bob', ['tea'], 3)
      ],
      null,
      '@alice'
    )

    expect(tally).toEqual({
      votes: { tea: 2 },
      voters: { tea: ['@alice', '@bob'] },
      totalVotes: 2,
      ownAnswerIds: ['tea']
    })
  })

  it('ignores what came after the end, and spoiled answers', () => {
    const tally = tallyPoll(
      POLL,
      [
        vote('@bob', ['coffee'], 1),
        vote('@bob', ['tea'], 9),
        vote('@carol', ['juice'], 2)
      ],
      5,
      '@alice'
    )

    expect(tally).toEqual({
      votes: { coffee: 1 },
      voters: { coffee: ['@bob'] },
      totalVotes: 1,
      ownAnswerIds: []
    })
  })

  it('keeps only as many answers as the poll allows', () => {
    expect(
      tallyPoll(POLL, [vote('@bob', ['coffee', 'tea'], 1)], null, '@bob')
    ).toEqual({
      votes: { coffee: 1 },
      voters: { coffee: ['@bob'] },
      totalVotes: 1,
      ownAnswerIds: ['coffee']
    })
  })
})

describe('pressAnswer', () => {
  it('replaces the answer of a poll of one choice, ignores the same one', () => {
    const poll = { maxSelections: 1, ownAnswerIds: ['tea'] }
    expect(pressAnswer(poll, 'coffee')).toEqual(['coffee'])
    expect(pressAnswer(poll, 'tea')).toBeNull()
  })

  it('adds or takes off an answer of a poll of several choices', () => {
    const poll = { maxSelections: 2, ownAnswerIds: ['tea'] }
    expect(pressAnswer(poll, 'coffee')).toEqual(['tea', 'coffee'])
    expect(pressAnswer(poll, 'tea')).toEqual([])
    expect(
      pressAnswer(
        { maxSelections: 2, ownAnswerIds: ['tea', 'coffee'] },
        'juice'
      )
    ).toEqual(['coffee', 'juice'])
  })
})

describe('readNewPoll', () => {
  it('trims the question and drops the empty answers', () => {
    expect(readNewPoll(' Lunch? ', ['Pizza ', '', ' Sushi'])).toEqual({
      question: 'Lunch?',
      answers: ['Pizza', 'Sushi']
    })
  })

  it('refuses a poll without a question or with fewer than two answers', () => {
    expect(readNewPoll('  ', ['A', 'B'])).toBeNull()
    expect(readNewPoll('Lunch?', ['Pizza', ' '])).toBeNull()
  })

  it('refuses a question or an answer longer than 150 characters', () => {
    const long = 'a'.repeat(MAX_POLL_TEXT_LENGTH + 1)
    const max = 'a'.repeat(MAX_POLL_TEXT_LENGTH)
    expect(readNewPoll(long, ['A', 'B'])).toBeNull()
    expect(readNewPoll('Lunch?', ['A', long])).toBeNull()
    expect(readNewPoll(max, ['A', ` ${max} `])).not.toBeNull()
  })
})
