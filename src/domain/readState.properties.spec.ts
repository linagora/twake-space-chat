import fc from 'fast-check'

import {
  chooseReceiptEvent,
  computeReceiptTargets,
  computeRoomUnread,
  computeSilentUnread,
  computeThreadUnread,
  computeTotalUnread,
  isUnread,
  listUnreadMentions,
  MAIN_TIMELINE,
  makeReadRoomState,
  type RoomFlags,
  type RoomReadState,
  type ThreadReadState,
  type TimelineReadState
} from './readState'

// The need (AGENTS.md « Unread », D22, D575, D615, D835): one count per room,
// the main timeline plus the threads the user takes part in; a mention counts
// wherever it is; « Mark as read » leaves nothing unread, in the main timeline
// and in every unread thread, followed or not; a receipt never goes back.

const timelineArb = (id: string): fc.Arbitrary<TimelineReadState> =>
  fc
    .record({
      unreadCount: fc.nat(40),
      mentionCount: fc.nat(10),
      hasEvent: fc.boolean(),
      mentionTimes: fc.uniqueArray(fc.nat(1000), { maxLength: 5 })
    })
    .map(({ unreadCount, mentionCount, hasEvent, mentionTimes }) => ({
      unreadCount,
      mentionCount,
      // a timeline that counts something has an event a receipt can point to
      latestEventId: hasEvent || unreadCount + mentionCount > 0 ? id : null,
      mentions: mentionTimes.map((at, i) => ({
        eventId: `${id}-m${String(i)}`,
        at
      }))
    }))

const threadArb = (index: number): fc.Arbitrary<ThreadReadState> =>
  fc
    .record({
      timeline: timelineArb(`$reply${String(index)}`),
      isParticipating: fc.boolean()
    })
    .map(({ timeline, isParticipating }) => ({
      ...timeline,
      threadId: `$root${String(index)}`,
      isParticipating
    }))

const roomArb: fc.Arbitrary<RoomReadState> = fc
  .record({
    main: timelineArb('$main'),
    threadCount: fc.nat(6)
  })
  .chain(({ main, threadCount }) =>
    fc
      .tuple(...Array.from({ length: threadCount }, (_, i) => threadArb(i)))
      .map(threads => ({ roomId: '!room:twake.app', main, threads }))
  )

const flagsArb: fc.Arbitrary<RoomFlags> = fc.record({
  notificationLevel: fc.constantFrom('all', 'mentions', 'none'),
  isMarkedUnread: fc.boolean(),
  tag: fc.constant(null),
  badgeEveryMessage: fc.boolean()
})

const ALL: RoomFlags = {
  notificationLevel: 'all',
  isMarkedUnread: false,
  tag: null
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0)

describe('read state, properties', () => {
  it('after « Mark as read » every count is 0, whatever the flags', () => {
    fc.assert(
      fc.property(roomArb, flagsArb, (room, flags) => {
        const read = makeReadRoomState(room)
        expect(computeRoomUnread(read, flags)).toMatchObject({
          unreadCount: 0,
          mentionCount: 0
        })
        expect(computeSilentUnread(read, flags)).toBe(0)
        expect(computeThreadUnread(read, flags)).toEqual({
          threadCount: 0,
          silentThreadCount: 0
        })
        expect(listUnreadMentions(read, flags)).toEqual([])
        expect(computeReceiptTargets(read)).toEqual([])
      })
    )
  })

  it('the receipts of « Mark as read » reach every unread timeline, followed thread or not, and no other', () => {
    fc.assert(
      fc.property(roomArb, room => {
        const targets = computeReceiptTargets(room)
        const timelines = [
          { threadId: MAIN_TIMELINE, ...room.main },
          ...room.threads
        ]
        const expected = timelines
          .filter(t => isUnread(t) && t.latestEventId !== null)
          .map(t => ({ threadId: t.threadId, eventId: t.latestEventId }))
        expect(targets).toEqual(expected)
      })
    )
  })

  it('a room count is the main timeline plus the threads the user takes part in; a mention counts in any thread', () => {
    fc.assert(
      fc.property(roomArb, room => {
        expect(computeRoomUnread(room, ALL)).toEqual({
          unreadCount:
            room.main.unreadCount +
            sum(
              room.threads
                .filter(t => t.isParticipating)
                .map(t => t.unreadCount)
            ),
          mentionCount:
            room.main.mentionCount + sum(room.threads.map(t => t.mentionCount))
        })
      })
    )
  })

  it('reading some timelines never makes a count grow, and reading all of them empties it', () => {
    fc.assert(
      fc.property(
        roomArb,
        flagsArb,
        fc.array(fc.boolean(), { minLength: 7, maxLength: 7 }),
        (room, flags, picks) => {
          const readAll = makeReadRoomState(room)
          const some: RoomReadState = {
            ...room,
            main: picks[0] ? readAll.main : room.main,
            threads: room.threads.map(
              (t, i) => (picks[i + 1] ? readAll.threads[i] : t) ?? t
            )
          }
          const before = computeRoomUnread(room, flags)
          const after = computeRoomUnread(some, flags)
          expect(after.unreadCount).toBeLessThanOrEqual(before.unreadCount)
          expect(after.mentionCount).toBeLessThanOrEqual(before.mentionCount)
          expect(computeSilentUnread(some, flags)).toBeLessThanOrEqual(
            computeSilentUnread(room, flags)
          )
        }
      )
    )
  })

  it('a muted room never shows more than an unmuted one, and « mentions only » keeps every mention', () => {
    fc.assert(
      fc.property(roomArb, flagsArb, (room, flags) => {
        const loud = computeRoomUnread(room, ALL)
        const shown = computeRoomUnread(room, flags)
        expect(shown.unreadCount).toBeLessThanOrEqual(loud.unreadCount)
        expect(shown.mentionCount).toBeLessThanOrEqual(loud.mentionCount)
        const expectedMentions = {
          mentions: loud.mentionCount,
          none: 0
        }[flags.notificationLevel as string]
        expect(shown.mentionCount).toBe(expectedMentions ?? shown.mentionCount)
      })
    )
  })

  it('the order of the threads changes no count, no mention list, no receipt set', () => {
    fc.assert(
      fc.property(
        roomArb,
        flagsArb,
        fc.infiniteStream(fc.nat()),
        (room, flags, rand) => {
          const shuffled = [...room.threads]
            .map(t => ({ t, k: rand.next().value as number }))
            .sort((a, b) => a.k - b.k)
            .map(({ t }) => t)
          const other = { ...room, threads: shuffled }
          expect(computeRoomUnread(other, flags)).toEqual(
            computeRoomUnread(room, flags)
          )
          expect(computeThreadUnread(other, flags)).toEqual(
            computeThreadUnread(room, flags)
          )
          const key = (m: { at: number; eventId: string }): string =>
            `${String(m.at)}:${m.eventId}`
          expect(listUnreadMentions(other, flags).map(key).sort()).toEqual(
            listUnreadMentions(room, flags).map(key).sort()
          )
          expect(listUnreadMentions(room, flags).map(m => m.at)).toEqual(
            listUnreadMentions(room, flags)
              .map(m => m.at)
              .toSorted((a, b) => a - b)
          )
          const set = (r: RoomReadState): string[] =>
            computeReceiptTargets(r)
              .map(x => `${x.threadId}>${x.eventId}`)
              .sort()
          expect(set(other)).toEqual(set(room))
        }
      )
    )
  })

  it('the mark « unread » is no count: it never enters a total', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            unreadCount: fc.nat(40),
            mentionCount: fc.nat(10),
            isMarkedUnread: fc.boolean()
          })
        ),
        counts => {
          expect(computeTotalUnread(counts)).toEqual({
            unreadCount: sum(counts.map(c => c.unreadCount)),
            mentionCount: sum(counts.map(c => c.mentionCount))
          })
        }
      )
    )
  })

  it('a receipt never goes back: whatever the user is shown, in any order, the read point only moves forward', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 30 }),
        fc.integer({ min: 0, max: 30 }),
        fc.array(fc.integer({ min: 0, max: 29 }), { maxLength: 20 }),
        (length, unread, shownIndexes) => {
          const ids = Array.from({ length }, (_, i) => `$e${String(i)}`)
          let remaining = Math.min(unread, length)
          let readPoint = length - remaining - 1
          for (const i of shownIndexes) {
            const chosen = chooseReceiptEvent(
              ids,
              remaining,
              ids[i % length] ?? null
            )
            if (chosen === null) continue
            const index = ids.indexOf(chosen)
            expect(index).toBeGreaterThan(readPoint)
            readPoint = index
            remaining = length - 1 - index
          }
        }
      )
    )
  })
})
