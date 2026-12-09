import { aMessage } from '@/test/builders'

import {
  countsAsUnread,
  findFirstUnreadId,
  groupAlbums,
  isEditable,
  isSameDay,
  isSelectable,
  lastOwnSentId,
  isTranslatable,
  startsDay,
  startsGroup,
  type Message
} from './message'
import { type Poll } from './poll'

const makeMessage = (overrides: Partial<Message>): Message =>
  aMessage({ text: '', ...overrides })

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

  it.each(['deleted', 'unsupported', 'legacyCall'] as const)(
    'skips a notice the count of the room leaves out: %s',
    notice => {
      expect(
        findFirstUnreadId(
          [
            makeMessage({ id: '$1', isOwn: false }),
            makeMessage({ id: '$gone', isOwn: false, notice })
          ],
          1
        )
      ).toBe('$1')
    }
  )

  it('keeps a missed call: the count of the room holds it (D577)', () => {
    expect(
      findFirstUnreadId(
        [
          makeMessage({ id: '$1', isOwn: false }),
          makeMessage({ id: '$ring', isOwn: false, notice: 'missedCall' })
        ],
        1
      )
    ).toBe('$ring')
  })

  it('stops at the oldest loaded one, and finds nothing without unread', () => {
    expect(findFirstUnreadId(messages, 10)).toBe('$1')
    expect(findFirstUnreadId(messages, 0)).toBe(null)
    expect(findFirstUnreadId([], 3)).toBe(null)
  })
})

const at = (iso: string): number => new Date(iso).getTime()

describe('isSameDay', () => {
  it('compares calendar days, not 24 hours', () => {
    expect(
      isSameDay(at('2026-10-05T00:10:00'), at('2026-10-05T23:50:00'))
    ).toBe(true)
    expect(
      isSameDay(at('2026-10-04T23:50:00'), at('2026-10-05T00:10:00'))
    ).toBe(false)
  })
})

describe('startsGroup and startsDay', () => {
  const first = makeMessage({ id: '$1', sentAt: at('2026-10-05T10:00:00') })

  it('starts a day and a group at the first message', () => {
    expect(startsDay([first], 0)).toBe(true)
    expect(startsGroup([first], 0)).toBe(true)
  })

  it('keeps one author talking in a row in the same group', () => {
    const next = makeMessage({ id: '$2', sentAt: at('2026-10-05T10:01:00') })

    expect(startsGroup([first, next], 1)).toBe(false)
    expect(startsDay([first, next], 1)).toBe(false)
  })

  it('starts a group for another author, a long pause or a new day', () => {
    const other = makeMessage({
      id: '$2',
      senderId: '@b:t',
      sentAt: at('2026-10-05T10:01:00')
    })
    const later = makeMessage({ id: '$3', sentAt: at('2026-10-05T10:10:00') })
    const tomorrow = makeMessage({
      id: '$4',
      sentAt: at('2026-10-06T10:00:00')
    })

    expect(startsGroup([first, other], 1)).toBe(true)
    expect(startsGroup([first, later], 1)).toBe(true)
    expect(startsGroup([first, tomorrow], 1)).toBe(true)
    expect(startsDay([first, tomorrow], 1)).toBe(true)
  })
})

describe('isEditable', () => {
  it('is a plain text of the user', () => {
    expect(isEditable(makeMessage({ isOwn: true }))).toBe(true)
    expect(isEditable(makeMessage({ isOwn: false }))).toBe(false)
    expect(isEditable(makeMessage({ isOwn: true, notice: 'deleted' }))).toBe(
      false
    )
  })

  it('is not a poll', () => {
    const poll: Poll = {
      question: 'Lunch?',
      answers: [],
      maxSelections: 1,
      isDisclosed: true,
      isAnonymous: false,
      endedAt: null,
      votes: {},
      voters: {},
      totalVotes: 0,
      ownAnswerIds: [],
      canVote: true,
      canEnd: true,
      canEdit: true
    }
    expect(isEditable(makeMessage({ isOwn: true, poll }))).toBe(false)
  })
})

/** A meeting of Twake Calendar, drawn as a card (D769). */
const calendarEvent: NonNullable<Message['calendarEvent']> = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  attendees: []
}

describe('a meeting of Twake Calendar in a message', () => {
  // Its text is the fallback of other clients, the card shows the meeting:
  // editing the one would leave the other telling something else
  it('is not editable, as a poll', () => {
    expect(
      isEditable(
        makeMessage({ isOwn: true, text: '📅 Sprint review', calendarEvent })
      )
    ).toBe(false)
  })

  it('is not offered to the Scribe to translate', () => {
    const received = makeMessage({
      isOwn: false,
      text: '📅 Réunion de lancement du projet avec toute l’équipe',
      calendarEvent
    })

    expect(isTranslatable({ ...received, calendarEvent: undefined })).toBe(true)
    expect(isTranslatable(received)).toBe(false)
  })
})

describe('isEditable, files', () => {
  const attachment = {
    kind: 'image',
    name: 'photo.png',
    mimeType: 'image/png',
    size: 3,
    isEncrypted: false,
    dimensions: null,
    duration: null
  } as const

  it('is the caption of a file, not a voice message', () => {
    expect(isEditable(makeMessage({ isOwn: true, attachment }))).toBe(true)
    expect(
      isEditable(
        makeMessage({
          isOwn: true,
          attachment: { ...attachment, voice: { waveform: [] } }
        })
      )
    ).toBe(false)
  })
})

describe('groupAlbums', () => {
  const T = at('2026-10-05T10:00:00')
  const image = (id: string, overrides: Partial<Message> = {}): Message =>
    makeMessage({
      id,
      sentAt: T,
      attachment: {
        kind: 'image',
        name: `${id}.png`,
        mimeType: 'image/png',
        size: null,
        isEncrypted: false,
        dimensions: null,
        duration: null
      },
      ...overrides
    })
  const ids = (runs: Message[][]): string[][] =>
    runs.map(run => run.map(message => message.id))

  it('joins the images one person sent together', () => {
    expect(
      ids(
        groupAlbums([
          image('a'),
          image('b', { sentAt: T + 30_000 }),
          image('c', { sentAt: T + 60_000 })
        ])
      )
    ).toEqual([['a', 'b', 'c']])
  })

  it('lets the first image answer a message and the last carry the caption', () => {
    const quote = { messageId: '$q', senderName: 'Bob', text: 'Photos?' }
    expect(
      ids(
        groupAlbums([
          image('reply', { replyTo: quote }),
          image('b'),
          image('caption', { text: 'Our trip' }),
          image('after')
        ])
      )
    ).toEqual([['reply', 'b', 'caption'], ['after']])
    expect(
      ids(groupAlbums([image('a'), image('late reply', { replyTo: quote })]))
    ).toEqual([['a'], ['late reply']])
  })

  it('keeps apart a caption, another author, a pause, a text', () => {
    expect(
      ids(
        groupAlbums([
          image('caption', { text: 'Look' }),
          image('a'),
          image('bob', { senderId: '@bob:twake.app' }),
          image('late', { senderId: '@bob:twake.app', sentAt: T + 61_000 }),
          makeMessage({ id: 'text', sentAt: T + 61_000 })
        ])
      )
    ).toEqual([['caption'], ['a'], ['bob'], ['late'], ['text']])
  })

  it('keeps two sends apart, however close (#567)', () => {
    const sent = (id: string, batch: string): Message => {
      const message = image(id)
      return {
        ...message,
        attachment: message.attachment && { ...message.attachment, batch }
      }
    }
    expect(
      ids(
        groupAlbums([
          sent('a', 'one'),
          sent('b', 'one'),
          sent('c', 'two'),
          image('other client')
        ])
      )
    ).toEqual([['a', 'b'], ['c'], ['other client']])
  })

  // The album bubble says « Forwarded message » for all its images: it may
  // not say it of one the sender wrote. A forward drops the batch of its
  // send, as an image of another client has none.
  it('keeps a forwarded image out of the album of one the sender wrote', () => {
    expect(
      ids(
        groupAlbums([
          image('forwarded', { isForwarded: true }),
          image('own', { sentAt: T + 5_000 })
        ])
      )
    ).toEqual([['forwarded'], ['own']])
  })

  it('keeps an image the sender wrote out of the album of a forwarded one', () => {
    expect(
      ids(
        groupAlbums([
          image('own'),
          image('forwarded', { isForwarded: true, sentAt: T + 5_000 })
        ])
      )
    ).toEqual([['own'], ['forwarded']])
  })

  it('splits a run of images where forwarded and own ones alternate', () => {
    expect(
      ids(
        groupAlbums([
          image('own a'),
          image('own b', { sentAt: T + 1_000 }),
          image('forwarded a', { isForwarded: true, sentAt: T + 2_000 }),
          image('forwarded b', { isForwarded: true, sentAt: T + 3_000 }),
          image('own c', { sentAt: T + 4_000 })
        ])
      )
    ).toEqual([['own a', 'own b'], ['forwarded a', 'forwarded b'], ['own c']])
  })

  it('joins the images one person forwarded together (D730)', () => {
    expect(
      ids(
        groupAlbums([
          image('a', { isForwarded: true }),
          image('b', { isForwarded: true, sentAt: T + 5_000 }),
          image('c', { isForwarded: true, sentAt: T + 10_000 })
        ])
      )
    ).toEqual([['a', 'b', 'c']])
  })

  it('starts again at the first unread and after ten images', () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      image(`i${String(index)}`)
    )
    expect(groupAlbums(many).map(run => run.length)).toEqual([10, 2])
    expect(ids(groupAlbums([image('a'), image('b'), image('c')], 'b'))).toEqual(
      [['a'], ['b', 'c']]
    )
  })

  // An album bubble shows no shield: an image the encryption did not vouch
  // for stays a message of its own, to show its mark (#1448)
  it('keeps an image that came in the clear out of an album, on both sides', () => {
    expect(
      ids(
        groupAlbums([
          image('a'),
          image('clear', { shield: 'not_encrypted', sentAt: T + 1_000 }),
          image('c', { sentAt: T + 2_000 })
        ])
      )
    ).toEqual([['a'], ['clear'], ['c']])
  })

  it('keeps an image from an unverified device out of an album (#1448)', () => {
    expect(
      ids(
        groupAlbums([
          image('unverified', { shield: 'unverified_device' }),
          image('b', { sentAt: T + 1_000 }),
          image('c', { sentAt: T + 2_000 })
        ])
      )
    ).toEqual([['unverified'], ['b', 'c']])
  })

  it('keeps a GIF out of an album where GIFs are off, for its notice (D146)', () => {
    const gif = image('gif', {
      attachment: {
        kind: 'image',
        name: 'dance.gif',
        mimeType: 'image/gif',
        size: null,
        isEncrypted: false,
        dimensions: null,
        duration: null
      }
    })
    const run = [image('a'), gif, image('b'), image('c')]

    expect(ids(groupAlbums(run))).toEqual([['a', 'gif', 'b', 'c']])
    expect(ids(groupAlbums(run, null, true))).toEqual([
      ['a'],
      ['gif'],
      ['b', 'c']
    ])
  })
})

// A call is one bubble with nothing to act on; only a missed one of someone
// else counts as unread (D682)
describe('a message that is a call line', () => {
  const call: Message['call'] = {
    direction: 'incoming',
    isVideo: false,
    outcome: 'missed'
  }
  const line = (overrides: Partial<Message> = {}): Message =>
    makeMessage({ id: '$call', isOwn: false, call, ...overrides })

  it('is an unread message of the room when it is a missed call of someone else', () => {
    expect(countsAsUnread(line())).toBe(true)
    expect(
      findFirstUnreadId([makeMessage({ id: '$1', isOwn: false }), line()], 1)
    ).toBe('$call')
  })

  it('is no unread message when answered, canceled or outgoing', () => {
    const answered: Message['call'] = {
      direction: 'incoming',
      isVideo: false,
      outcome: 'answered',
      durationMs: 5_000
    }
    const canceled: Message['call'] = {
      direction: 'outgoing',
      isVideo: false,
      outcome: 'canceled'
    }
    expect(countsAsUnread(line({ call: answered }))).toBe(false)
    expect(countsAsUnread(line({ call: canceled }))).toBe(false)
    expect(countsAsUnread(line({ call: canceled, isOwn: true }))).toBe(false)
    expect(
      findFirstUnreadId(
        [makeMessage({ id: '$1', isOwn: false }), line({ call: answered })],
        1
      )
    ).toBe('$1')
  })

  it('still counts the missed call inferred from a ring (D577)', () => {
    expect(countsAsUnread(line({ notice: 'missedCall' }))).toBe(true)
  })

  it('cannot be ticked in selection mode', () => {
    expect(isSelectable(line())).toBe(false)
    expect(isSelectable(makeMessage({ id: '$m' }))).toBe(true)
  })

  it('starts a group, and so does the message after it from the same person', () => {
    const at = Date.parse('2026-10-05T10:00:00')
    const messages = [
      makeMessage({ id: '$1', senderId: '@a:t', sentAt: at }),
      line({ senderId: '@a:t', sentAt: at + 1_000 }),
      makeMessage({ id: '$2', senderId: '@a:t', sentAt: at + 2_000 })
    ]
    expect(startsGroup(messages, 1)).toBe(true)
    expect(startsGroup(messages, 2)).toBe(true)
  })
})

describe('lastOwnSentId', () => {
  it('is null when no message is the user’s', () => {
    expect(lastOwnSentId([aMessage({ id: '$a' })])).toBeNull()
  })

  it('is the newest own message that is sent', () => {
    const messages = [
      aMessage({ id: '$a', isOwn: true }),
      aMessage({ id: '$b', isOwn: true })
    ]
    expect(lastOwnSentId(messages)).toBe('$b')
  })

  it('skips an own message still sending or failed', () => {
    const messages = [
      aMessage({ id: '$a', isOwn: true }),
      aMessage({ id: '$b', isOwn: true, sendStatus: 'sending' }),
      aMessage({ id: '$c', isOwn: true, sendStatus: 'failed' })
    ]
    expect(lastOwnSentId(messages)).toBe('$a')
  })

  it('skips a deleted message, which shows no status', () => {
    const messages = [
      aMessage({ id: '$a', isOwn: true }),
      aMessage({ id: '$b', isOwn: true, notice: 'deleted' })
    ]
    expect(lastOwnSentId(messages)).toBe('$a')
  })

  it('ignores the messages of others after the own one', () => {
    const messages = [
      aMessage({ id: '$a', isOwn: true }),
      aMessage({ id: '$b' })
    ]
    expect(lastOwnSentId(messages)).toBe('$a')
  })
})
