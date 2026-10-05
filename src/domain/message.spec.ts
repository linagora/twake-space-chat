import { matchesQuery, normalizeMessageText, type Message } from './message'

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
  text: '',
  html: null,
  undecryptable: null,
  attachment: null,
  sentAt: 1,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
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
        dimensions: null
      }
    })

    expect(matchesQuery(message, 'budget')).toBe(true)
  })

  it('matches nothing for an empty query', () => {
    expect(matchesQuery(makeMessage({ text: 'hello' }), '  ')).toBe(false)
  })
})
