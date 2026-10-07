import { readNewPoll, tallyPoll, type PollResponse } from './poll'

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
      totalVotes: 2,
      ownAnswerId: 'tea'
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
      totalVotes: 1,
      ownAnswerId: null
    })
  })

  it('keeps only as many answers as the poll allows', () => {
    expect(
      tallyPoll(POLL, [vote('@bob', ['coffee', 'tea'], 1)], null, '@bob')
    ).toEqual({ votes: { coffee: 1 }, totalVotes: 1, ownAnswerId: 'coffee' })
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
})
