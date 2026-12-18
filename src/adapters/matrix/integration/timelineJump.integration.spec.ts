import { makeLongRoom, watchWire, type LongRoom } from './longRoom'

const MESSAGES = 130
const FAR = 5
const MIDDLE = 40

const RUN = String(Date.now())

async function readDownToLatest(
  room: LongRoom,
  anchor: string
): Promise<number> {
  const { app } = room.reader
  let pages = 0
  while (
    pages < 10 &&
    (await app.messages.fetchChatView(room.roomId, anchor))?.hasNewerMessages
  ) {
    const loaded = await app.messages.loadNewerMessages(room.roomId, anchor)
    expect(loaded).toEqual({ ok: true })
    pages += 1
  }
  return pages
}

const idsOf = (messages: readonly { id: string }[] | undefined): string[] =>
  (messages ?? []).map(message => message.id)

describe('a jump to a message far back, on a real Synapse', () => {
  let room: LongRoom
  const started: LongRoom[] = []

  beforeAll(async () => {
    room = await makeLongRoom(`jump${RUN}`, MESSAGES, false)
    started.push(room)
  }, 120_000)

  afterAll(() => {
    for (const { reader } of started) reader.chat.stop()
  })

  it('shows a message far back with the history around it in three requests', async () => {
    const { app, chat } = room.reader
    const anchor = room.ids[FAR] ?? ''
    const wire = watchWire()
    try {
      const view = await app.messages.fetchChatView(room.roomId, anchor)
      await Promise.all([
        chat.timelines.saveOlderMessages(room.roomId, anchor),
        app.messages.loadNewerMessages(room.roomId, anchor)
      ])
      const around = await app.messages.fetchChatView(room.roomId, anchor)

      expect(idsOf(view?.messages)).toContain(anchor)
      expect(view?.hasNewerMessages).toBe(true)
      expect(idsOf(around?.messages)).toEqual(
        expect.arrayContaining([room.ids[FAR - 1], anchor, room.ids[FAR + 1]])
      )
      expect(wire.count('/context/')).toBe(1)
      expect(
        wire.count('/context/') + wire.count('/messages')
      ).toBeLessThanOrEqual(3)
    } finally {
      wire.stop()
    }
  }, 60_000)

  it('reaches the latest messages by newer pages, then pages older ones from there', async () => {
    const { app } = room.reader
    const anchor = room.ids[MIDDLE] ?? ''
    await app.messages.fetchChatView(room.roomId, anchor)

    const pages = await readDownToLatest(room, anchor)
    const latest = await app.messages.fetchChatView(room.roomId)

    expect(pages).toBeLessThanOrEqual(4)
    expect(latest?.hasNewerMessages).toBe(false)
    expect(idsOf(latest?.messages)).toEqual(
      expect.arrayContaining([anchor, room.ids.at(-1)])
    )
    expect(latest?.hasOlderMessages).toBe(true)
    expect(
      await app.messages.loadOlderMessages(room.roomId, 'pointer')
    ).toEqual({ ok: true })
    const older = await app.messages.fetchChatView(room.roomId)
    expect(idsOf(older?.messages)).toContain(room.ids[MIDDLE - 1])
  }, 60_000)
})

describe('a jump to a message far back in an encrypted room, on a real Synapse', () => {
  let room: LongRoom

  const started: LongRoom[] = []

  beforeAll(async () => {
    room = await makeLongRoom(`jumpsecret${RUN}`, MESSAGES, true)
    started.push(room)
  }, 180_000)

  afterAll(async () => {
    await new Promise(resolve => setTimeout(resolve, 2000))
    for (const { reader } of started) reader.chat.stop()
  })

  it('shows the text of a message far back, decrypted', async () => {
    const { app } = room.reader
    const anchor = room.ids[FAR] ?? ''
    const deadline = Date.now() + 40_000
    let shown: { text: string; undecryptable: unknown } | undefined
    while (Date.now() < deadline && shown?.text !== `message ${String(FAR)}`) {
      const view = await app.messages.fetchChatView(room.roomId, anchor)
      shown = view?.messages.find(message => message.id === anchor)
      await new Promise(resolve => setTimeout(resolve, 500))
    }

    expect(shown?.text).toBe(`message ${String(FAR)}`)
    expect(shown?.undecryptable).toBe(null)
  }, 60_000)
})
