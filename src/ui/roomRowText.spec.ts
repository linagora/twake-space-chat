import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type RoomPreview } from '@/domain/roomPreview'
import { aRoom } from '@/test/builders'

import { describeLastMessage, describeTime } from './roomRowText'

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

  it('shows the name of a file as plain text', () => {
    expect(
      describeLastMessage(
        entryWith({ kind: 'file', text: '__init__.py', isFileName: true }),
        t,
        'en'
      )
    ).toMatchObject({ preview: '__init__.py', isPreviewPlain: true })
  })

  it('keeps the Markdown of the caption of a file', () => {
    const row = describeLastMessage(
      entryWith({ kind: 'file', text: 'For **Monday**' }),
      t,
      'en'
    )

    expect(row.preview).toBe('For **Monday**')
    expect(row).not.toMatchObject({ isPreviewPlain: true })
  })

  it('says « File » for a file without a name', () => {
    expect(
      describeLastMessage(entryWith({ kind: 'file', text: '' }), t, 'en')
        .preview
    ).toBe('rooms.preview.file {}')
  })

  it('shows no message under a space, whose card no longer shows them (D170)', () => {
    const entry = { ...entryWith({}), room: aRoom({ isSpace: true }) }

    expect(describeLastMessage(entry, t, 'en')).toEqual({})
  })
})

// The same day, in the zone of the machine: a row shows the time alone
const NOW = new Date(2026, 9, 13, 20, 0).getTime()
const AT_1707 = new Date(2026, 9, 13, 17, 7).getTime()

/** A room of a list kept by the last session: no message, only when it moved. */
const quietEntry = (lastActivityAt: number, id = 'quiet'): RoomListEntry => ({
  ...entryWith({}),
  room: aRoom({ id }),
  lastMessage: null,
  lastActivityAt
})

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
})
