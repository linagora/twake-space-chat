// One suite of behaviours for `Timelines`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// A message far back (a pin, a link) is shown by a jump to it, never by
// paging the latest messages back to it (Clément, 2026-11-06).
import { type Timelines } from '@/application/ports/Timelines'

export interface TimelinesSubject {
  port: Timelines
  roomId: string
  /**
   * A message far back: out of the latest messages the port holds, with
   * older history above it.
   */
  farId: string
  /** The latest message of the room. */
  latestId: string
  /**
   * A room whose first message comes after more than 30 events that are no
   * message (states, joins, name changes): a page of the server holds none.
   */
  noisyRoom: { roomId: string; firstId: string }
  /** A room of the kind, none of its older pages loaded yet. */
  unreadRoom: (kind: UnreadKind) => Promise<UnreadRoom>
}

/**
 * Where the user stopped in the main timeline: a read receipt among the latest
 * messages (`held`) or far back (`receipt`), their own last message far back
 * (`own`), nowhere in a room of less than 300 messages (`never`), or a receipt
 * more than 300 messages back (`deep`).
 */
export type UnreadKind = 'held' | 'receipt' | 'own' | 'never' | 'deep'

export interface UnreadRoom {
  port: Timelines
  roomId: string
  /** What the user read or wrote last; the first message for `never`. */
  readPointId: string
  /** The message that follows it. */
  firstUnreadId: string
}

/** More than enough pages to cross any room of the subjects. */
const MAX_PAGES = 20

export function describeTimelinesContract(
  make: () => Promise<TimelinesSubject>
): void {
  let subject: TimelinesSubject
  let port: Timelines

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  const idsOf = async (anchorEventId?: string): Promise<string[]> =>
    (await port.fetchRoomMessages(subject.roomId, anchorEventId)).map(
      message => message.id
    )

  /** Pages down from the message far back until nothing is newer. */
  async function readDownToLatest(): Promise<void> {
    const { roomId, farId } = subject
    for (
      let page = 0;
      page < MAX_PAGES && (await port.fetchHasNewerMessages(roomId, farId));
      page += 1
    ) {
      expect(await port.saveNewerMessages(roomId, farId)).toEqual({ ok: true })
    }
  }

  it('holds a message far back in the view around it, apart from the latest', async () => {
    const around = await idsOf(subject.farId)

    expect(around).toContain(subject.farId)
    expect(around).not.toContain(subject.latestId)
    expect(
      await port.fetchHasNewerMessages(subject.roomId, subject.farId)
    ).toBe(true)
  })

  it('reaches the latest messages by newer pages from a message far back', async () => {
    await idsOf(subject.farId)

    await readDownToLatest()

    expect(
      await port.fetchHasNewerMessages(subject.roomId, subject.farId)
    ).toBe(false)
    expect(await port.fetchHasNewerMessages(subject.roomId)).toBe(false)
    const latest = await idsOf()
    expect(latest).toContain(subject.farId)
    expect(latest).toContain(subject.latestId)
  })

  it('still pages back from the latest once a jump has reached them', async () => {
    await idsOf(subject.farId)
    await readDownToLatest()
    const before = await idsOf()

    expect(await port.fetchHasOlderMessages(subject.roomId)).toBe(true)
    expect(await port.saveOlderMessages(subject.roomId)).toEqual({ ok: true })

    const after = await idsOf()
    expect(after.length).toBeGreaterThan(before.length)
    expect(after.at(-1)).toBe(subject.latestId)
    expect(after.indexOf(subject.farId)).toBeGreaterThan(0)
  })

  it('names the first message of the room in one request, whatever the pages held', async () => {
    const first = await port.fetchFirstMessageId(subject.roomId)

    expect(first).not.toBeNull()
    expect(first).not.toBe(subject.latestId)
    // Out of the latest messages: older history lies above them
    expect(await idsOf()).not.toContain(first)
  })

  it('names the first message even when more than 30 events that are no message come before it', async () => {
    const { roomId, firstId } = subject.noisyRoom

    expect(await port.fetchFirstMessageId(roomId)).toBe(firstId)
  })

  // A mention received while away must be counted and reached: the history
  // is read back to where the user stopped (Clément, 2026-11-27)
  describe('the unread history', () => {
    async function open(kind: UnreadKind): Promise<
      UnreadRoom & {
        held: () => Promise<string[]>
        load: () => Promise<void>
      }
    > {
      const room = await subject.unreadRoom(kind)
      return {
        ...room,
        held: async () =>
          (await room.port.fetchRoomMessages(room.roomId)).map(
            message => message.id
          ),
        load: async () => {
          expect(await room.port.saveUnreadHistory(room.roomId)).toEqual({
            ok: true
          })
        }
      }
    }

    it('loads nothing when what the user read is already held', async () => {
      const room = await open('held')
      const before = await room.held()
      expect(before).toContain(room.readPointId)

      await room.load()

      expect(await room.held()).toEqual(before)
    })

    it.each([
      ['their read receipt', 'receipt' as const],
      ['their own last message', 'own' as const]
    ])('loads back to %s, no further, and only once', async (_what, kind) => {
      const room = await open(kind)
      expect(await room.held()).not.toContain(room.readPointId)

      await room.load()

      const loaded = await room.held()
      expect(loaded).toContain(room.readPointId)
      expect(loaded).toContain(room.firstUnreadId)
      expect(await room.port.fetchHasOlderMessages(room.roomId)).toBe(true)

      await room.load()

      expect(await room.held()).toEqual(loaded)
    })

    it('loads to the start of a room the user never read', async () => {
      const room = await open('never')
      expect(await room.held()).not.toContain(room.readPointId)

      await room.load()

      expect(await room.held()).toContain(room.readPointId)
      expect(await room.port.fetchHasOlderMessages(room.roomId)).toBe(false)
    })

    it('stops at about 300 messages, however often asked', async () => {
      const room = await open('deep')

      await room.load()

      const loaded = await room.held()
      expect(loaded.length).toBeGreaterThanOrEqual(270)
      expect(loaded.length).toBeLessThanOrEqual(330)
      expect(loaded).not.toContain(room.readPointId)
      expect(await room.port.fetchHasOlderMessages(room.roomId)).toBe(true)

      await room.load()

      expect(await room.held()).toEqual(loaded)
    })
  })
}
