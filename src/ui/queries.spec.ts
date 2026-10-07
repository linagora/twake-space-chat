import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'

import { keepUnchangedMessages } from './queries'

const message = (id: string, text = id): Message => ({
  id,
  senderId: '@a:x',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text,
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
  sendStatus: 'sent'
})

const view = (messages: Message[], hasOlderMessages = true): ChatView => ({
  info: {
    roomId: '!r',
    name: 'Room',
    avatarUrl: null,
    memberCount: 2,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  },
  messages,
  hasOlderMessages
})

describe('keepUnchangedMessages', () => {
  it('keeps the identity of a message an older page shifted', () => {
    const before = view([message('b'), message('c')])
    const after = view([message('a'), message('b'), message('c')])

    const shared = keepUnchangedMessages(before, after) as ChatView

    expect(shared.messages.map(m => m.id)).toEqual(['a', 'b', 'c'])
    expect(shared.messages[1]).toBe(before.messages[0])
    expect(shared.messages[2]).toBe(before.messages[1])
  })

  it('gives a new identity to a message that changed, and keeps the view when nothing did', () => {
    const before = view([message('a'), message('b')])
    const edited = view([message('a'), message('b', 'b, corrected')])
    const same = view([message('a'), message('b')])

    const withEdit = keepUnchangedMessages(before, edited) as ChatView
    expect(withEdit.messages[0]).toBe(before.messages[0])
    expect(withEdit.messages[1]).not.toBe(before.messages[1])
    expect(withEdit.messages[1]?.text).toBe('b, corrected')
    expect(keepUnchangedMessages(before, same)).toBe(before)
  })

  it('takes the new view as is when there was none', () => {
    const after = view([message('a')])

    expect(keepUnchangedMessages(undefined, after)).toBe(after)
    expect(keepUnchangedMessages(after, null)).toBe(null)
  })
})
