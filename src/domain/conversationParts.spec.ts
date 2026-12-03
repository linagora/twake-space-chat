import {
  type EmptyCardFacts,
  type FooterFacts,
  type TimelineHeadFacts,
  emptyCardOf,
  footerOf,
  shownTimelineOf,
  timelineHeadOf
} from './conversationParts'
import { type Room } from './room'

/*
 * Which parts of the conversation pane show (issue #741, D582): the card of
 * an empty chat, the bar under it, the head of the timeline, and what the
 * timeline lists. Each rule from the facts alone.
 */

type CardRoom = Pick<Room, 'kind'>
const CHANNEL: CardRoom = { kind: 'discussion' }
const BROADCAST: CardRoom = { kind: 'broadcast' }

/** An empty channel, read, where the user may post. */
const cardFacts = (
  over: Partial<EmptyCardFacts<CardRoom>> = {}
): EmptyCardFacts<CardRoom> => ({
  isLanding: false,
  isWaiting: false,
  hasView: true,
  isEmpty: true,
  room: CHANNEL,
  isEmbedded: false,
  isAssistantRoom: false,
  isPeerBlocked: false,
  mayPost: true,
  ...over
})

/** A room read where the user may post, nobody gone nor blocked. */
const footerFacts = (over: Partial<FooterFacts> = {}): FooterFacts => ({
  hasView: true,
  isAbsent: false,
  isSettled: true,
  isOutside: false,
  isLanding: false,
  isPeerGone: false,
  isPeerBlocked: false,
  peerId: null,
  mayPost: true,
  isRecording: false,
  replacedBy: null,
  ...over
})

/** A room read, with one message and nothing older. */
const headFacts = (
  over: Partial<TimelineHeadFacts> = {}
): TimelineHeadFacts => ({
  isLanding: false,
  history: { hasOlderMessages: false, messageCount: 1 },
  predecessor: null,
  isAbsent: false,
  isSettled: true,
  isOutside: false,
  isWaiting: false,
  hasTimedOut: false,
  ...over
})

describe('emptyCardOf', () => {
  describe('never while the conversation is not shown yet', () => {
    it.each<[string, Partial<EmptyCardFacts<CardRoom>>]>([
      ['a space, which has its landing (D170)', { isLanding: true }],
      ['while the room is awaited', { isWaiting: true }],
      ['before the room is read', { hasView: false }],
      ['a broadcast, before it is read', { hasView: false, room: BROADCAST }],
      [
        'the assistant room, while it is awaited',
        { isWaiting: true, isAssistantRoom: true }
      ]
    ])('%s', (_, over) => {
      expect(emptyCardOf(cardFacts(over))).toBeNull()
    })
  })

  describe('an empty broadcast channel invites its followers', () => {
    it.each([false, true])('inside Twake Space: %s', isEmbedded => {
      expect(emptyCardOf(cardFacts({ room: BROADCAST, isEmbedded }))).toEqual({
        kind: 'broadcast',
        room: BROADCAST,
        isEmbedded
      })
    })

    it('even when it is the room of the assistant', () => {
      expect(
        emptyCardOf(cardFacts({ room: BROADCAST, isAssistantRoom: true }))
      ).toEqual({ kind: 'broadcast', room: BROADCAST, isEmbedded: false })
    })

    it('not once it has messages', () => {
      expect(
        emptyCardOf(cardFacts({ room: BROADCAST, isEmpty: false }))
      ).toBeNull()
    })
  })

  describe('the assistant of the user keeps its card (D153)', () => {
    it.each([true, false])('the room empty: %s', isEmpty => {
      expect(
        emptyCardOf(cardFacts({ isAssistantRoom: true, isEmpty }))
      ).toEqual({ kind: 'assistant' })
    })

    it('never inside Twake Space, where an empty one is plain', () => {
      expect(
        emptyCardOf(cardFacts({ isAssistantRoom: true, isEmbedded: true }))
      ).toEqual({ kind: 'embedded' })
    })
  })

  describe('an empty conversation', () => {
    it.each<[string, Partial<EmptyCardFacts<CardRoom>>, string]>([
      ['greets with what it offers', {}, 'congrats'],
      ['invites no reader to write', { mayPost: false }, 'read-only'],
      [
        'of a blocked person is not a new chat',
        { isPeerBlocked: true },
        'blocked'
      ],
      [
        'of a blocked person who could not post either',
        { isPeerBlocked: true, mayPost: false },
        'blocked'
      ],
      ['inside Twake Space is plain', { isEmbedded: true }, 'embedded'],
      [
        'inside Twake Space, with a blocked person, is plain',
        { isEmbedded: true, isPeerBlocked: true },
        'embedded'
      ],
      ['not in the list yet still greets', { room: undefined }, 'congrats']
    ])('%s', (_, over, kind) => {
      expect(emptyCardOf(cardFacts(over))).toEqual({ kind })
    })
  })

  it('shows no card over messages', () => {
    expect(emptyCardOf(cardFacts({ isEmpty: false }))).toBeNull()
  })
})

describe('footerOf', () => {
  describe('in a direct message, the other party decides first (D186)', () => {
    it.each<[string, Partial<FooterFacts>]>([
      ['the other left', { isPeerGone: true }],
      [
        'the other left, the user blocked them',
        { isPeerGone: true, isPeerBlocked: true, peerId: '@p:t' }
      ],
      [
        'the other left, though the user could not post',
        { isPeerGone: true, mayPost: false }
      ]
    ])('%s: nobody to write to', (_, over) => {
      expect(footerOf(footerFacts(over))).toEqual({ kind: 'gone' })
    })

    it('a blocked person: « Unblock user » in place of the composer', () => {
      expect(
        footerOf(footerFacts({ isPeerBlocked: true, peerId: '@p:t' }))
      ).toEqual({ kind: 'blocked', userId: '@p:t' })
    })

    it('a blocked person whose id is not known yet: no unblock bar', () => {
      expect(
        footerOf(footerFacts({ isPeerBlocked: true, peerId: null }))
      ).toEqual({ kind: 'composer' })
    })

    it.each<[string, Partial<FooterFacts>]>([
      ['gone', { isPeerGone: true }],
      ['blocked', { isPeerBlocked: true, peerId: '@p:t' }]
    ])('the other %s, before the room is read: not said yet', (_, over) => {
      expect(footerOf(footerFacts({ hasView: false, ...over }))).toEqual({
        kind: 'composer'
      })
    })
  })

  describe('where the user may post', () => {
    it.each<[boolean, string]>([
      [false, 'composer'],
      [true, 'recorder']
    ])('recording a voice message: %s', (isRecording, kind) => {
      expect(footerOf(footerFacts({ isRecording }))).toEqual({ kind })
    })
  })

  describe('while the room is awaited', () => {
    // The head shows its skeleton meanwhile: the composer keeps its place,
    // disabled, so that nothing jumps when the room comes
    const awaited = (over: Partial<FooterFacts> = {}): FooterFacts =>
      footerFacts({
        hasView: false,
        isAbsent: true,
        isSettled: false,
        isOutside: false,
        mayPost: false,
        ...over
      })

    it('the composer stays, disabled, with its usual placeholder', () => {
      expect(footerOf(awaited())).toEqual({ kind: 'waiting' })
    })

    it('a query not answered yet (undefined view): as ever, no disabled flash', () => {
      expect(footerOf(awaited({ isAbsent: false, mayPost: true }))).toEqual({
        kind: 'composer'
      })
    })

    it('once the room has had its time: nothing (D166)', () => {
      expect(footerOf(awaited({ isSettled: true }))).toBeNull()
    })
  })

  describe('where the user may not post', () => {
    const closed = (over: Partial<FooterFacts>): Partial<FooterFacts> => ({
      mayPost: false,
      ...over
    })

    it('an upgraded room points to the one that replaces it', () => {
      expect(footerOf(footerFacts(closed({ replacedBy: '!new:t' })))).toEqual({
        kind: 'replaced',
        replacedBy: '!new:t'
      })
    })

    it('the composer stays, disabled, saying why', () => {
      expect(footerOf(footerFacts(closed({})))).toEqual({
        kind: 'cannot-post'
      })
    })

    it.each<[string, Partial<FooterFacts>]>([
      ['a room that is not there (D166)', { isAbsent: true }],
      [
        'a room the user is not in, its preview read (D166)',
        { isAbsent: true, isSettled: false, isOutside: true }
      ],
      ['a space, which has its landing', { isLanding: true }],
      [
        'a space, while its room is awaited (D170)',
        { isAbsent: true, isSettled: false, isLanding: true }
      ]
    ])('%s: nothing', (_, over) => {
      expect(footerOf(footerFacts(closed(over)))).toBeNull()
    })

    it('an upgraded room the user left still points to the new one', () => {
      expect(
        footerOf(footerFacts(closed({ isAbsent: true, replacedBy: '!new:t' })))
      ).toEqual({ kind: 'replaced', replacedBy: '!new:t' })
    })
  })
})

describe('timelineHeadOf', () => {
  describe('the history of the room', () => {
    it('offers older messages while some remain, never the older room', () => {
      expect(
        timelineHeadOf(
          headFacts({
            history: { hasOlderMessages: true, messageCount: 1 },
            predecessor: '!old:t'
          })
        )
      ).toMatchObject({ hasOlder: true, predecessor: null })
    })

    it('links an upgraded room to the room it continues, at its start (#462)', () => {
      expect(
        timelineHeadOf(headFacts({ predecessor: '!old:t' }))
      ).toMatchObject({ hasOlder: false, predecessor: '!old:t' })
    })

    it.each<[string, number, number | undefined, number | null]>([
      ['says since when a chat came back after Delete chat', 1, 500, 500],
      ['says nothing of it before a message came back', 0, 500, null],
      ['says nothing without a Delete chat', 1, undefined, null]
    ])('%s (D186)', (_, messageCount, deletedBefore, expected) => {
      expect(
        timelineHeadOf(
          headFacts({
            history: {
              hasOlderMessages: false,
              messageCount,
              ...(deletedBefore === undefined ? {} : { deletedBefore })
            }
          })
        ).deletedBefore
      ).toBe(expected)
    })

    it.each<[string, Partial<TimelineHeadFacts>]>([
      ['a space, which has its landing (D170)', { isLanding: true }],
      ['a room not read yet', { history: null }]
    ])('%s: none of it', (_, over) => {
      expect(
        timelineHeadOf(
          headFacts({
            history: {
              hasOlderMessages: true,
              deletedBefore: 500,
              messageCount: 1
            },
            predecessor: '!old:t',
            ...over
          })
        )
      ).toMatchObject({
        hasOlder: false,
        deletedBefore: null,
        predecessor: null
      })
    })
  })

  describe('a room that is not there', () => {
    it.each<[boolean, boolean, boolean, boolean]>([
      [false, true, true, false],
      [true, true, false, true],
      [true, false, true, true],
      [true, false, false, false]
    ])(
      'absent %s, settled %s, outside %s: unavailable %s',
      (isAbsent, isSettled, isOutside, expected) => {
        expect(
          timelineHeadOf(headFacts({ isAbsent, isSettled, isOutside }))
            .isUnavailable
        ).toBe(expected)
      }
    )
  })

  describe('the wait', () => {
    it.each<[boolean, boolean, 'skeleton' | 'failed' | null]>([
      [false, false, null],
      [false, true, null],
      [true, false, 'skeleton'],
      [true, true, 'failed']
    ])('waiting %s, too long %s: %s', (isWaiting, hasTimedOut, loading) => {
      expect(
        timelineHeadOf(headFacts({ isWaiting, hasTimedOut })).loading
      ).toBe(loading)
    })
  })
})

describe('shownTimelineOf', () => {
  interface Line {
    id: string
    isCallThreadRoot?: true
  }
  const call: Line = { id: 'call', isCallThreadRoot: true }
  const said: Line = { id: 'said' }
  const messages: readonly Line[] = [said, call]
  const lines = ['joined']

  it('lists every message and line of a room', () => {
    expect(shownTimelineOf(messages, lines, false)).toEqual({
      messages,
      lines
    })
  })

  it('keeps of a space the calls alone, whose thread is read there (D170, D172)', () => {
    expect(shownTimelineOf(messages, lines, true)).toEqual({
      messages: [call],
      lines: []
    })
  })

  it('keeps the lines of a room not read yet unknown', () => {
    expect(shownTimelineOf(messages, undefined, false).lines).toBeUndefined()
  })
})
