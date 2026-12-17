import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import { canMoveToThread, movesWithItsQuote } from './moveToThread'

const aMovableReply = (overrides: Partial<Message> = {}): Message =>
  aMessage({
    id: '$m',
    text: 'at noon, downstairs',
    isOwn: true,
    sendStatus: 'sent',
    replyTo: {
      messageId: '$q',
      senderName: 'Bob',
      senderId: '@bob:t',
      text: 'where do we eat?'
    },
    ...overrides
  })

describe('canMoveToThread', () => {
  it('offers to move a reply of the user to a message still there', () => {
    expect(canMoveToThread(aMovableReply())).toBe(true)
  })

  it('offers to move a corrected reply: its latest text goes', () => {
    expect(canMoveToThread(aMovableReply({ isEdited: true }))).toBe(true)
  })

  it('offers to move a message of the user that answers nothing', () => {
    expect(canMoveToThread(aMovableReply({ replyTo: null }))).toBe(true)
  })

  it('offers to move a reply whose quoted message was deleted', () => {
    expect(
      canMoveToThread(
        aMovableReply({
          replyTo: {
            messageId: '$q',
            senderName: 'Bob',
            senderId: '@bob:t',
            text: '',
            isDeleted: true
          }
        })
      )
    ).toBe(true)
  })

  it.each<[string, Partial<Message>]>([
    ['a message of someone else', { isOwn: false }],
    [
      'a message of someone else that answers nothing',
      { isOwn: false, replyTo: null }
    ],
    ['a message still on its way', { sendStatus: 'sending' }],
    ['a message that failed to go out', { sendStatus: 'failed' }],
    ['a message it cannot decrypt', { undecryptable: 'missing_keys' }],
    ['a deleted message', { notice: 'deleted', text: '' }],
    ['a message the app does not draw', { notice: 'unsupported' }],
    [
      'a poll',
      {
        poll: {
          question: 'Pizza or sushi?',
          answers: [
            { id: 'a', text: 'Pizza' },
            { id: 'b', text: 'Sushi' }
          ],
          maxSelections: 1,
          isDisclosed: true,
          isAnonymous: false,
          endedAt: null,
          votes: {},
          voters: {},
          totalVotes: 0,
          ownAnswerIds: [],
          canVote: true,
          canEnd: true,
          canEdit: true
        }
      }
    ],
    [
      'a message that already has a thread of its own',
      {
        thread: {
          threadId: '$m',
          title: 'at noon, downstairs',
          replyCount: 1,
          lastReply: null,
          repliers: [],
          unread: { unreadCount: 0, mentionCount: 0 },
          isParticipating: true
        }
      }
    ]
  ])('offers nothing for %s', (_case, overrides) => {
    expect(canMoveToThread(aMovableReply(overrides))).toBe(false)
  })
})

describe('movesWithItsQuote', () => {
  it('moves a reply at once when its quoted message still stands', () => {
    expect(movesWithItsQuote(aMovableReply())).toBe(true)
  })

  it.each<[string, Partial<Message>]>([
    ['a message that quotes nothing', { replyTo: null }],
    [
      'a reply whose quoted message was deleted',
      {
        replyTo: {
          messageId: '$q',
          senderName: 'Bob',
          senderId: '@bob:t',
          text: '',
          isDeleted: true
        }
      }
    ]
  ])('lets the user choose the thread for %s', (_case, overrides) => {
    expect(movesWithItsQuote(aMovableReply(overrides))).toBe(false)
  })
})
