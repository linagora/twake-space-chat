import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type RoomPreview } from '@/domain/roomPreview'
import { type SpaceNode } from '@/domain/spaceTree'
import { aRoom } from '@/test/builders'

import {
  describeLastMessage,
  describeSpaceTime,
  describeTime
} from './roomRowText'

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

  it('says a reaction to a message of the user in place of the last message', () => {
    const entry = {
      ...entryWith({}),
      lastReaction: { key: '👍', senderName: 'bob', sentAt: 2 }
    }

    expect(describeLastMessage(entry, t, 'en')).toEqual({
      sender: 'bob',
      preview: 'rooms.preview.reaction {"key":"👍"}'
    })
  })

  it('marks a picture or a video with its icon', () => {
    expect(
      describeLastMessage(entryWith({ kind: 'image', text: '' }), t, 'en').media
    ).toBe('image')
    expect(describeLastMessage(entryWith({}), t, 'en').media).toBeUndefined()
  })

  it('shows no message under a space, whose card no longer shows them (D170)', () => {
    const entry = { ...entryWith({}), room: aRoom({ isSpace: true }) }

    expect(describeLastMessage(entry, t, 'en')).toEqual({})
  })
})

// The same day, in the zone of the machine: a row shows the time alone
const NOW = new Date(2026, 9, 13, 20, 0).getTime()
const AT_1707 = new Date(2026, 9, 13, 17, 7).getTime()
const AT_1830 = new Date(2026, 9, 13, 18, 30).getTime()

/** A room of a list kept by the last session: no message, only when it moved. */
const quietEntry = (lastActivityAt: number, id = 'quiet'): RoomListEntry => ({
  ...entryWith({}),
  room: aRoom({ id }),
  lastMessage: null,
  lastActivityAt
})

const spaceOf = (
  item: RoomListEntry,
  ...children: SpaceNode<RoomListEntry>[]
): SpaceNode<RoomListEntry> => ({ item, children })

describe('the time of a row', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows when a room without a message last moved', () => {
    expect(describeTime(quietEntry(AT_1707), 'en', '24h')).toBe('17:07')
  })

  it('shows when a room last moved when the kept list has no message field', () => {
    // A list kept by an older session: the field is absent, not null
    const { lastMessage: _absent, ...kept } = quietEntry(AT_1707)

    expect(describeTime(kept as RoomListEntry, 'en', '24h')).toBe('17:07')
  })

  it('shows no time for a room without a message that never moved', () => {
    expect(describeTime(quietEntry(0), 'en', '24h')).toBeUndefined()
  })

  it('shows no time for a space where nothing ever moved, itself included', () => {
    const space = spaceOf(
      quietEntry(0, 'space'),
      spaceOf(quietEntry(0, 'channel')),
      spaceOf(quietEntry(0, 'sub-space'), spaceOf(quietEntry(0, 'deep')))
    )

    expect(describeSpaceTime(space, 'en', '24h')).toBeUndefined()
  })

  it('shows on a space without a message the time of the message of its channel', () => {
    const space = spaceOf(
      quietEntry(0, 'space'),
      spaceOf(quietEntry(0, 'silent')),
      spaceOf(entryWith({ sentAt: AT_1830 }))
    )

    expect(describeSpaceTime(space, 'en', '24h')).toBe('18:30')
  })
})
