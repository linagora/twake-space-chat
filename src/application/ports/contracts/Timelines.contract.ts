import { type Timelines } from '@/application/ports/Timelines'

export interface TimelinesSubject {
  port: Timelines
  roomId: string
  farId: string
  latestId: string
  noisyRoom: { roomId: string; firstId: string }
}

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
    expect(await idsOf()).not.toContain(first)
  })

  it('names the first message even when more than 30 events that are no message come before it', async () => {
    const { roomId, firstId } = subject.noisyRoom

    expect(await port.fetchFirstMessageId(roomId)).toBe(firstId)
  })
}
