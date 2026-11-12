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
}
