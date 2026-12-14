import { aMessage, aRoom } from '@/test/builders'

import { type Message } from './message'
import {
  NEW_MESSAGES_MARK,
  TRANSCRIPT_MAX_CHARS,
  makeTranscript,
  offersAssistantPanel
} from './roomTranscript'

describe('the rooms that offer the assistant panel', () => {
  it('is offered in a clear channel and in a clear direct message', () => {
    expect(offersAssistantPanel(aRoom())).toBe(true)
    expect(
      offersAssistantPanel(aRoom({ kind: 'direct', directUserId: '@b:t' }))
    ).toBe(true)
  })

  // The stack of the workplace keeps the conversation: the text of an
  // encrypted room never goes there, whatever the switch of the Scribe says
  it('is never offered in an encrypted room', () => {
    expect(offersAssistantPanel(aRoom({ isEncrypted: true }))).toBe(false)
    expect(
      offersAssistantPanel(
        aRoom({ kind: 'direct', directUserId: '@b:t', isEncrypted: true })
      )
    ).toBe(false)
  })

  it('is never offered for a space', () => {
    expect(offersAssistantPanel(aRoom({ isSpace: true }))).toBe(false)
  })
})

describe('the messages of a room as the text of the assistant', () => {
  it('says who wrote what, the oldest first', () => {
    const { text } = makeTranscript(
      [
        aMessage({
          id: '$1',
          senderName: 'Alice',
          text: 'Lunch at noon?'
        }),
        aMessage({
          id: '$2',
          senderName: 'Bob',
          text: 'Noon is fine'
        })
      ],
      null
    )

    const lines = text.split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('Alice')
    expect(lines[0]).toContain('Lunch at noon?')
    expect(lines[1]).toContain('Bob: Noon is fine')
  })

  it('is empty for a room with no message', () => {
    expect(makeTranscript([], null)).toEqual({ text: '', hasNew: false })
  })

  it('leaves out what cannot be read: undecryptable, deleted and unsent messages', () => {
    const { text } = makeTranscript(
      [
        aMessage({ id: '$1', text: 'Kept one' }),
        aMessage({ id: '$2', text: '', undecryptable: 'missing_keys' }),
        aMessage({ id: '$3', text: 'Secret', undecryptable: 'missing_keys' }),
        aMessage({ id: '$4', text: '', notice: 'deleted' }),
        aMessage({ id: '$5', text: 'Still on its way', sendStatus: 'sending' }),
        aMessage({ id: '$6', text: 'Never left', sendStatus: 'failed' }),
        aMessage({ id: '$7', text: 'Kept two' })
      ],
      null
    )

    expect(text.split('\n')).toHaveLength(2)
    expect(text).toContain('Kept one')
    expect(text).toContain('Kept two')
    expect(text).not.toContain('Secret')
    expect(text).not.toContain('on its way')
    expect(text).not.toContain('Never left')
  })

  it('leaves out a message that says nothing', () => {
    const { text } = makeTranscript(
      [aMessage({ id: '$1', text: '   ' }), aMessage({ id: '$2', text: 'Hi' })],
      null
    )

    expect(text.split('\n')).toHaveLength(1)
  })
})

describe('the new messages', () => {
  const messages = [
    aMessage({ id: '$1', text: 'Read before' }),
    aMessage({ id: '$2', text: 'First unread' }),
    aMessage({ id: '$3', text: 'Second unread' })
  ]

  it('are marked by a line above the first one the user had not read', () => {
    const { text, hasNew } = makeTranscript(messages, '$2')

    expect(hasNew).toBe(true)
    const lines = text.split('\n')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toContain('Read before')
    expect(lines[1]).toBe(NEW_MESSAGES_MARK)
    expect(lines[2]).toContain('First unread')
    expect(lines[3]).toContain('Second unread')
  })

  it('are not marked when the user had read everything', () => {
    const { text, hasNew } = makeTranscript(messages, null)

    expect(hasNew).toBe(false)
    expect(text).not.toContain(NEW_MESSAGES_MARK)
  })

  it('are not marked when the first unread message is not in the text', () => {
    const { text, hasNew } = makeTranscript(messages, '$unknown')

    expect(hasNew).toBe(false)
    expect(text).not.toContain(NEW_MESSAGES_MARK)
  })

  it('start at the first message that can be read when the unread one cannot', () => {
    const { text } = makeTranscript(
      [
        aMessage({ id: '$1', text: 'Read before' }),
        aMessage({ id: '$2', text: '', notice: 'deleted' }),
        aMessage({ id: '$3', text: 'Unread and readable' })
      ],
      '$2'
    )

    const lines = text.split('\n')
    expect(lines[1]).toBe(NEW_MESSAGES_MARK)
    expect(lines[2]).toContain('Unread and readable')
  })
})

describe('a text that is bounded', () => {
  const crowd = (count: number, size: number): Message[] =>
    Array.from({ length: count }, (_, index) =>
      aMessage({
        id: `$${String(index)}`,
        senderName: 'Alice',
        text: `message ${String(index)} ${'x'.repeat(size)}`
      })
    )

  it('is never longer than the limit, which keeps the newest messages', () => {
    const { text } = makeTranscript(crowd(300, 1000), null)

    expect(text.length).toBeLessThanOrEqual(TRANSCRIPT_MAX_CHARS)
    expect(text).toContain('message 299 ')
    expect(text).not.toContain('message 0 ')
  })

  it('drops whole messages from the start, not half of one', () => {
    const { text } = makeTranscript(crowd(10, 100), null, 500)

    expect(text.length).toBeLessThanOrEqual(500)
    for (const line of text.split('\n')) {
      expect(line).toMatch(/Alice: message \d+ x{100}$/)
    }
    expect(text).toContain('message 9 ')
  })

  it('keeps the last message even when it is longer than the limit alone, cut', () => {
    const { text } = makeTranscript(
      [
        aMessage({ id: '$1', text: 'Before' }),
        aMessage({ id: '$2', senderName: 'Alice', text: 'y'.repeat(5000) })
      ],
      null,
      300
    )

    expect(text.length).toBeLessThanOrEqual(300)
    expect(text).toContain('Alice')
    expect(text).not.toContain('Before')
  })
})
