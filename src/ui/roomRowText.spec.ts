import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type RoomPreview } from '@/domain/roomPreview'
import { aRoom } from '@/test/builders'

import { describeLastMessage } from './roomRowText'

const entryWith = (lastMessage: Partial<RoomPreview>): RoomListEntry => ({
  room: aRoom(),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 0,
  notificationLevel: 'all',
  lastMessage: {
    kind: 'text',
    text: 'waves',
    senderName: 'alice',
    isOwn: false,
    sentAt: Date.UTC(2026, 9, 13, 17, 7),
    tick: null,
    ...lastMessage
  }
})

const t = (key: string, options?: Record<string, unknown>): string =>
  `${key} ${JSON.stringify(options ?? {})}`

describe('describeLastMessage', () => {
  it('draws an action as « * alice waves », without the sender', () => {
    expect(describeLastMessage(entryWith({ isEmote: true }), t, 'en')).toEqual({
      sender: undefined,
      preview: '* alice waves',
      tick: undefined
    })
  })

  it('draws the call notice from its own time, not from its text', () => {
    const { preview } = describeLastMessage(
      entryWith({
        isCallThreadRoot: true,
        text: 'Meeting started at 05:07 PM'
      }),
      t,
      'en'
    )

    expect(preview).toMatch(/^call\.threadRoot .*5:07/)
  })
})
