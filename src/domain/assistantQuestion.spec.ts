import { aMessage } from '@/test/builders'

import { answerText, findOpenQuestion } from './assistantQuestion'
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
  it('puts the buttons on the newest marked question of an asker', () => {
    const messages = [question('$older'), question('$newer')]

    expect(findOpenQuestion(messages, [ASSISTANT], NOW)?.messageId).toBe(
      '$newer'
    )
  })

  it('gives none to the marked question of a third party, which hides nothing', () => {
    const fromStranger = question('$stranger', { senderId: '@stranger:t' })

    expect(findOpenQuestion([fromStranger], [ASSISTANT], NOW)).toBe(null)
    expect(
      findOpenQuestion([question('$asked'), fromStranger], [ASSISTANT], NOW)
        ?.messageId
    ).toBe('$asked')
  })

  it('takes the questions of the creator as well', () => {
    const fromCreator = question('$creator', { senderId: '@creator:t' })

    expect(
      findOpenQuestion(
        [question('$asked'), fromCreator],
        [ASSISTANT, '@creator:t'],
        NOW
      )?.messageId
    ).toBe('$creator')
  })

  it('closes once the user wrote after the question', () => {
    const reply = makeMessage({ id: '$reply', isOwn: true, text: 'Wait' })

    expect(findOpenQuestion([question('$q'), reply], [ASSISTANT], NOW)).toBe(
      null
    )
  })

  it('stays open while an answer of the user is on its way, which it waits for', () => {
    const answer = makeMessage({
      id: '$answer',
      isOwn: true,
      text: 'oui',
      sendStatus: 'sending'
    })

    expect(
      findOpenQuestion([question('$q'), answer], [ASSISTANT], NOW)
    ).toMatchObject({ messageId: '$q', isAnswering: true })
    expect(findOpenQuestion([question('$q')], [ASSISTANT], NOW)).toMatchObject({
      isAnswering: false
    })
  })

  it('stays open after an answer that failed to go out, kept to send again', () => {
    const failed = makeMessage({
      id: '$failed',
      isOwn: true,
      text: 'non',
      sendStatus: 'failed'
    })
    const unrelated = makeMessage({
      id: '$unrelated',
      isOwn: true,
      text: 'Hello',
      sendStatus: 'failed'
    })

    expect(
      findOpenQuestion([question('$q'), failed, unrelated], [ASSISTANT], NOW)
    ).toMatchObject({
      messageId: '$q',
      isAnswering: false,
      failedAnswerId: '$failed'
    })
    expect(findOpenQuestion([question('$q')], [ASSISTANT], NOW)).toMatchObject({
      failedAnswerId: null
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

    expect(findOpenQuestion([expired], [ASSISTANT], NOW)).toBe(null)
    expect(findOpenQuestion([question('$q')], [ASSISTANT], NOW)).toMatchObject({
      closesAt: NOW + HOUR
    })
    expect(findOpenQuestion([lasting], [ASSISTANT], NOW)).toMatchObject({
      closesAt: NOW + HOUR
    })
    expect(findOpenQuestion([lasting], [ASSISTANT], NOW + HOUR)).toBe(null)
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
      findOpenQuestion([question('$q'), unreadable], [ASSISTANT], NOW)
    ).toBe(null)
    expect(
      findOpenQuestion([question('$q'), malformed], [ASSISTANT], NOW)
    ).toBe(null)
    expect(findOpenQuestion([question('$q'), deleted], [ASSISTANT], NOW)).toBe(
      null
    )
    expect(
      findOpenQuestion([question('$q'), plain], [ASSISTANT], NOW)?.messageId
    ).toBe('$q')
  })
})

describe('answerText', () => {
  it('answers « oui » or « non » in French, « yes » or « no » otherwise', () => {
    expect(answerText('yes', 'fr')).toBe('oui')
    expect(answerText('no', 'fr')).toBe('non')
    expect(answerText('yes', 'en')).toBe('yes')
    expect(answerText('no', 'de')).toBe('no')
  })
})
