import { buildActivity, type ActivityReaction } from './activity'
import { type Message } from './message'
import { type ThreadSummary } from './thread'

const message = (id: string, sentAt: number): Message => ({
  id,
  senderId: '@bob:t',
  senderName: 'Bob',
  senderAvatarUrl: null,
  isFromBot: false,
  text: 'hello',
  html: null,
  undecryptable: null,
  notice: null,
  attachment: null,
  sentAt,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
})

const thread = (
  threadId: string,
  lastAt: number,
  isParticipating: boolean
): ThreadSummary => ({
  threadId,
  title: threadId,
  replyCount: 1,
  lastReply: {
    senderId: '@bob:t',
    senderName: 'Bob',
    text: 'x',
    sentAt: lastAt
  },
  unread: { unreadCount: 0, mentionCount: 0 },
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
