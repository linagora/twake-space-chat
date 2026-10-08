import { findFirstUnreadId, type Message } from './message'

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
