import {
  findFirstUnreadId,
  matchesQuery,
  normalizeMessageText,
  type Message
} from './message'

describe('normalizeMessageText', () => {
  it('trims the text', () => {
    expect(normalizeMessageText('  hello \n')).toBe('hello')
  })

  it('refuses an empty or blank text', () => {
    expect(normalizeMessageText('')).toBe(null)
    expect(normalizeMessageText(' \n\t ')).toBe(null)
  })
})

const makeMessage = (overrides: Partial<Message>): Message => ({
  id: '$1',
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text: '',
  html: null,
  undecryptable: null,
  notice: null,
  attachment: null,
  sentAt: 1,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent',
  ...overrides
})

describe('matchesQuery', () => {
  it('ignores case and accents', () => {
    const message = makeMessage({ text: 'La RÉUNION est à 10h' })

    expect(matchesQuery(message, 'reunion')).toBe(true)
    expect(matchesQuery(message, 'RÉUNION 10h')).toBe(true)
  })

  it('needs every word of the query', () => {
    expect(
      matchesQuery(makeMessage({ text: 'quantum computing' }), 'quantum ai')
    ).toBe(false)
  })

  it('looks in the name of the file too', () => {
    const message = makeMessage({
      attachment: {
        kind: 'file',
        name: 'Budget 2026.pdf',
        mimeType: 'application/pdf',
        size: 1,
        isEncrypted: false,
        dimensions: null,
        duration: null
      }
    })

    expect(matchesQuery(message, 'budget')).toBe(true)
  })

  it('matches nothing for an empty query', () => {
    expect(matchesQuery(makeMessage({ text: 'hello' }), '  ')).toBe(false)
  })
})

describe('findFirstUnreadId', () => {
  const messages = [
    makeMessage({ id: '$1', isOwn: false }),
    makeMessage({ id: '$2', isOwn: false }),
    makeMessage({ id: '$mine', isOwn: true }),
    makeMessage({ id: '$3', isOwn: false })
  ]

  it('finds the first of the last unread messages of others', () => {
    expect(findFirstUnreadId(messages, 2)).toBe('$2')
  })

  it('stops at the oldest loaded one, and finds nothing without unread', () => {
    expect(findFirstUnreadId(messages, 10)).toBe('$1')
    expect(findFirstUnreadId(messages, 0)).toBe(null)
    expect(findFirstUnreadId([], 3)).toBe(null)
  })
})
