// Clément, 2026-11-20: a user replied to a message in the main timeline
// where a thread would have been better. « Move to thread » is offered on a
// message that can go there: one of the user, a reply whose quoted message
// still stands, sent, readable, a plain message (no notice, no poll), with no
// thread of its own. Anything else has no such action (absent, not disabled).
// Where it is (main timeline, may post, may delete) is the screen's to say.
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import { canMoveToThread } from './moveToThread'

/** A reply of the user to « $q », sent: the message that can move. */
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

  it.each<[string, Partial<Message>]>([
    ['a message of someone else', { isOwn: false }],
    ['a message that answers nothing', { replyTo: null }],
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
