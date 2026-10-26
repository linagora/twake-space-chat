import { aMessage, aThread } from '@/test/builders'

import { buildActivity, type ActivityReaction } from './activity'
import { type Message } from './message'
import { type ThreadSummary } from './thread'

const message = (id: string, sentAt: number): Message =>
  aMessage({ id, senderId: '@bob:t', senderName: 'Bob', text: 'hello', sentAt })

const thread = (
  threadId: string,
  lastAt: number,
  isParticipating: boolean
): ThreadSummary =>
  aThread({
    threadId,
    title: threadId,
    lastReply: {
      senderId: '@bob:t',
      senderName: 'Bob',
      text: 'x',
      sentAt: lastAt
    },
    isParticipating
  })

describe('buildActivity', () => {
  it('puts the newest mentions first', () => {
    const activity = buildActivity(
      [
        { roomId: '!a', roomName: 'A', message: message('$old', 1) },
        { roomId: '!b', roomName: 'B', message: message('$new', 2) }
      ],
      []
    )

    expect(activity.mentions.map(entry => entry.message.id)).toEqual([
      '$new',
      '$old'
    ])
  })

  it('keeps only the threads the user follows, the most active first', () => {
    const activity = buildActivity(
      [],
      [
        { roomId: '!a', roomName: 'A', thread: thread('$quiet', 1, true) },
        { roomId: '!a', roomName: 'A', thread: thread('$other', 9, false) },
        { roomId: '!b', roomName: 'B', thread: thread('$busy', 5, true) }
      ]
    )

    expect(activity.threads.map(entry => entry.thread.threadId)).toEqual([
      '$busy',
      '$quiet'
    ])
  })

  it("drops a followed thread whose last reply is the user's own", () => {
    const own = { ...thread('$own', 5, true), lastOwnReplyAt: 5 }
    const activity = buildActivity(
      [],
      [{ roomId: '!a', roomName: 'A', thread: own }]
    )

    expect(activity.threads).toEqual([])
  })

  it('puts the newest reactions first', () => {
    const reaction = (key: string, reactedAt: number): ActivityReaction => ({
      roomId: '!a',
      roomName: 'A',
      key,
      senderName: 'Bob',
      reactedAt,
      message: message('$m', 1)
    })

    const activity = buildActivity([], [], [reaction('a', 1), reaction('b', 2)])

    expect(activity.reactions.map(entry => entry.key)).toEqual(['b', 'a'])
  })
})
