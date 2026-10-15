import { aMessage, aThread } from '@/test/builders'

import { findOpenQuestion } from './assistantQuestion'
import { type Message } from './message'

const HOUR = 60 * 60 * 1000
const NOW = new Date('2026-10-08T12:00:00Z').getTime()

/** Sent an hour ago: well within the 24 h of a question. */
const makeMessage = (overrides: Partial<Message>): Message =>
  aMessage({ sentAt: NOW - HOUR, ...overrides })

const ASSISTANT = '@assistant:t'

const question = (id: string, overrides: Partial<Message> = {}): Message =>
  makeMessage({
    id,
    senderId: ASSISTANT,
    text: 'Shall I send it?',
    question: { id: `q-${id}`, expiresAt: NOW + HOUR },
    ...overrides
  })

describe('findOpenQuestion', () => {
  it('carries the text, the title and the meeting for the card', () => {
    const meeting = { withIds: ['@m:t'], startTs: 1, endTs: 2 }
    const open = findOpenQuestion(
      [
        question('$m', {
          question: {
            id: 'q-m',
            expiresAt: NOW + HOUR,
            title: 'Call',
            meeting
          }
        })
      ],
      [],
      [ASSISTANT],
      NOW
    )

    expect(open).toMatchObject({
      text: 'Shall I send it?',
      title: 'Call',
      meeting
    })
  })

  it('puts the buttons on the newest marked question of an asker', () => {
    const messages = [question('$older'), question('$newer')]

    expect(findOpenQuestion(messages, [], [ASSISTANT], NOW)?.messageId).toBe(
      '$newer'
    )
  })

  it('gives none to the marked question of a third party, which hides nothing', () => {
    const fromStranger = question('$stranger', { senderId: '@stranger:t' })

    expect(findOpenQuestion([fromStranger], [], [ASSISTANT], NOW)).toBe(null)
    expect(
      findOpenQuestion([question('$asked'), fromStranger], [], [ASSISTANT], NOW)
        ?.messageId
    ).toBe('$asked')
  })

  it('takes the questions of the creator as well', () => {
    const fromCreator = question('$creator', { senderId: '@creator:t' })

    expect(
      findOpenQuestion(
        [question('$asked'), fromCreator],
        [],
        [ASSISTANT, '@creator:t'],
        NOW
      )?.messageId
    ).toBe('$creator')
  })

  it('closes once the user wrote after the question', () => {
    const reply = makeMessage({ id: '$reply', isOwn: true, text: 'Wait' })

    expect(
      findOpenQuestion([question('$q'), reply], [], [ASSISTANT], NOW)
    ).toBe(null)
  })

  it('closes once the user replied in any thread after the question', () => {
    const repliedBefore = aThread({
      threadId: '$before',
      lastOwnReplyAt: NOW - 2 * HOUR
    })
    const othersOnly = aThread({
      threadId: '$others',
      lastReply: { senderId: '@b:t', senderName: 'B', text: 'hi', sentAt: NOW }
    })
    const repliedAfter = aThread({
      threadId: '$after',
      lastOwnReplyAt: NOW - HOUR + 1
    })

    expect(
      findOpenQuestion(
        [question('$q')],
        [repliedBefore, othersOnly],
        [ASSISTANT],
        NOW
      )?.messageId
    ).toBe('$q')
    // The harness takes a reply in a thread as one in the room
    expect(
      findOpenQuestion(
        [question('$q')],
        [repliedBefore, othersOnly, repliedAfter],
        [ASSISTANT],
        NOW
      )
    ).toBe(null)
  })

  it('stays open past messages of the user that have not gone out, and leaves them to the timeline', () => {
    const sending = makeMessage({
      id: '$sending',
      isOwn: true,
      text: 'oui',
      sendStatus: 'sending'
    })
    const failed = makeMessage({
      id: '$failed',
      isOwn: true,
      text: 'non',
      sendStatus: 'failed'
    })

    // A typed answer that failed has its own retry in the timeline
    expect(
      findOpenQuestion([question('$q'), sending, failed], [], [ASSISTANT], NOW)
    ).toMatchObject({
      messageId: '$q',
      questionId: 'q-$q',
      closesAt: NOW + HOUR
    })
  })

  it('closes when the question expires, and at the latest 24 h after it', () => {
    const expired = question('$expired', {
      question: { id: 'q', expiresAt: NOW }
    })
    const lasting = question('$lasting', {
      sentAt: NOW - 23 * HOUR,
      question: { id: 'q', expiresAt: NOW + 5 * HOUR }
    })

    expect(findOpenQuestion([expired], [], [ASSISTANT], NOW)).toBe(null)
    expect(
      findOpenQuestion([question('$q')], [], [ASSISTANT], NOW)
    ).toMatchObject({ closesAt: NOW + HOUR })
    expect(findOpenQuestion([lasting], [], [ASSISTANT], NOW)).toMatchObject({
      closesAt: NOW + HOUR
    })
    expect(findOpenQuestion([lasting], [], [ASSISTANT], NOW + HOUR)).toBe(null)
  })

  it('opens no older question past a newer message of an asker it cannot read', () => {
    const unreadable = makeMessage({
      id: '$unreadable',
      senderId: ASSISTANT,
      undecryptable: 'missing_keys'
    })
    const deleted = makeMessage({
      id: '$deleted',
      senderId: ASSISTANT,
      notice: 'deleted'
    })
    const plain = makeMessage({ id: '$plain', senderId: ASSISTANT, text: 'Ok' })
    const malformed = question('$malformed', { question: 'malformed' })

    expect(
      findOpenQuestion([question('$q'), unreadable], [], [ASSISTANT], NOW)
    ).toBe(null)
    expect(
      findOpenQuestion([question('$q'), malformed], [], [ASSISTANT], NOW)
    ).toBe(null)
    expect(
      findOpenQuestion([question('$q'), deleted], [], [ASSISTANT], NOW)
    ).toBe(null)
    expect(
      findOpenQuestion([question('$q'), plain], [], [ASSISTANT], NOW)?.messageId
    ).toBe('$q')
  })
})
