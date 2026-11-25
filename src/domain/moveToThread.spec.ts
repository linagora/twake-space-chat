// Clément, 2026-11-20: a user replied to a message in the main timeline
// where a thread would have been better. Widened by Clément, 2026-11-25
// (« Oui je pense » to « any of your messages, choosing the thread »):
// « Move to thread » is offered on any message of the user, a reply or not,
// sent, readable, a plain message (no notice, no poll), with no thread of its
// own. Anything else has no such action (absent, not disabled). Where it is
// (main timeline, may post, may delete) is the screen's to say.
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import { canMoveToThread, movesWithItsQuote } from './moveToThread'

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

  // 2026-11-25: the thread is then chosen in a dialog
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

// D771, Clément, 2026-11-25: a reply whose quoted message still stands goes
// at once into the thread of that message; any other movable message waits
// for the user to choose a thread in the dialog.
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
