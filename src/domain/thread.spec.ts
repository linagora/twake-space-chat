import { aThread } from '@/test/builders'

import {
  computeThreadTitle,
  sortThreadsByActivity,
  type ThreadSummary
} from './thread'

const makeThread = (threadId: string, sentAt?: number): ThreadSummary =>
  aThread({
    threadId,
    title: threadId,
    lastReply: sentAt
      ? { senderId: '@a:t', senderName: 'A', text: 'hi', sentAt }
      : null,
    isParticipating: false
  })

describe('computeThreadTitle', () => {
  it('is the root message', () => {
    expect(computeThreadTitle('how about we organize a meeting')).toBe(
      'how about we organize a meeting'
    )
  })

  it('keeps the first line only', () => {
    expect(computeThreadTitle('Release plan\nstep 1\nstep 2')).toBe(
      'Release plan'
    )
  })

  it('cuts a long message with an ellipsis', () => {
    const title = computeThreadTitle('word '.repeat(60))

    expect(title).toHaveLength(100)
    expect(title.endsWith('…')).toBe(true)
  })

  it('is empty for an empty root', () => {
    expect(computeThreadTitle('  \n ')).toBe('')
  })
})

describe('sortThreadsByActivity', () => {
  it('puts the most recent reply first, and silent threads last', () => {
    const sorted = sortThreadsByActivity([
      makeThread('$old', 100),
      makeThread('$silent'),
      makeThread('$new', 300)
    ])

    expect(sorted.map(thread => thread.threadId)).toEqual([
      '$new',
      '$old',
      '$silent'
    ])
  })
})
