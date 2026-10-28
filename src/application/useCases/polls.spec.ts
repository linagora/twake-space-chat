import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Polls } from '@/application/ports/Polls'

import {
  makeCreatePoll,
  makeEditPoll,
  makeEndPoll,
  makeVotePoll
} from './polls'

/** Polls that keep what they are asked to send. */
const makePolls = (): Polls & { sent: unknown[][] } => {
  const sent: unknown[][] = []
  const keep = (...args: unknown[]): Promise<{ ok: true }> => {
    sent.push(args)
    return Promise.resolve({ ok: true })
  }
  return {
    sent,
    saveStart: keep,
    saveEdit: keep,
    saveResponse: keep,
    saveEnd: keep
  }
}

describe('createPoll', () => {
  it('sends the trimmed poll, and tracks only how many answers', async () => {
    const polls = makePolls()
    const analytics = new InMemoryAnalytics()

    const result = await makeCreatePoll({ polls, analytics })(
      '!room',
      ' Lunch? ',
      ['Pizza', ' ', 'Sushi '],
      { isMultiple: true, isAnonymous: true },
      'keyboard'
    )

    expect(result).toEqual({ ok: true })
    expect(polls.sent).toEqual([
      ['!room', 'Lunch?', ['Pizza', 'Sushi'], 2, true]
    ])
    expect(analytics.events).toEqual([
      {
        name: 'poll_created',
        roomId: '!room',
        answerCount: 2,
        input: 'keyboard'
      }
    ])
  })

  it('refuses a poll with one answer, sending nothing', async () => {
    const polls = makePolls()
    const analytics = new InMemoryAnalytics()

    const result = await makeCreatePoll({ polls, analytics })(
      '!room',
      'Lunch?',
      ['Pizza'],
      { isMultiple: false, isAnonymous: false },
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'invalid_poll' })
    expect(polls.sent).toEqual([])
    expect(analytics.events).toContainEqual({
      name: 'poll_create_failed',
      roomId: '!room',
      errorCode: 'invalid_poll'
    })
  })
})

describe('votePoll and endPoll', () => {
  it('send the response and the end of the poll, tracked', async () => {
    const polls = makePolls()
    const analytics = new InMemoryAnalytics()

    await makeVotePoll({ polls, analytics })('!room', '$poll', ['a'], 'pointer')
    await makeEndPoll({ polls, analytics })('!room', '$poll', 'pointer')

    expect(polls.sent).toEqual([
      ['!room', '$poll', ['a']],
      ['!room', '$poll']
    ])
    expect(analytics.events.map(event => event.name)).toEqual([
      'poll_voted',
      'poll_ended'
    ])
  })
})

describe('editPoll', () => {
  it('replaces the poll with the trimmed one, and tracks no text', async () => {
    const polls = makePolls()
    const analytics = new InMemoryAnalytics()

    const result = await makeEditPoll({ polls, analytics })(
      '!room',
      '$poll',
      ' Dinner? ',
      ['Pizza', 'Sushi '],
      { isMultiple: false, isAnonymous: false },
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(polls.sent).toEqual([
      ['!room', '$poll', 'Dinner?', ['Pizza', 'Sushi'], 1, false]
    ])
    expect(analytics.events).toEqual([
      { name: 'poll_edited', roomId: '!room', input: 'pointer' }
    ])
  })
})
