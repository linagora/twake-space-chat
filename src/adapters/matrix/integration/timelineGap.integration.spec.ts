// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// A laptop that sleeps misses more events of a room than the sync window
// (20): Synapse then answers `limited` with the latest ones, and the older
// pages must still come in the order the server has them (bug seen on a
// real Synapse, 2026-12-03: 1-20 | 41-45 | 21-40 | 46-65, the messages "lost";
// for a reader that came after the 40 messages: 21-40 | 41-45 | ..., "misplaced").
import { buildCreateRoomOptions } from '../MatrixRoomManagement'
import { startUser, makeSharedRoom, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())
const BEFORE = 40
const MISSED = 25

const headerOf = (init: RequestInit | undefined, name: string): string => {
  const headers = new Headers(init?.headers)
  return headers.get(name) ?? ''
}

/** Fails the sync requests of one user, and only of that one: the network is gone. */
function cutSyncOf(accessToken: string): { restore: () => void } {
  const realFetch = globalThis.fetch
  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString()
    const headers = input instanceof Request ? input.headers : undefined
    const bearer =
      headerOf(init, 'authorization') || (headers?.get('authorization') ?? '')
    return url.includes('/sync') && bearer === `Bearer ${accessToken}`
      ? Promise.reject(new TypeError('offline'))
      : realFetch(input, init)
  }
  return {
    restore: () => {
      globalThis.fetch = realFetch
    }
  }
}

describe('a gap in the sync of a room, on a real Synapse', () => {
  let reader: ChatUser
  let sender: ChatUser

  beforeAll(async () => {
    reader = await startUser(`gapreader${RUN}`)
    sender = await startUser(`gapsender${RUN}`)
  }, 120_000)

  afterAll(() => {
    reader.chat.stop()
    sender.chat.stop()
  })

  /** The reader holds the latest messages, falls asleep, wakes, scrolls up to the first. */
  async function sleepThenScrollUp(
    roomId: string,
    sent: string[],
    who: ChatUser
  ): Promise<string[]> {
    const send = async (count: number): Promise<void> => {
      for (let i = 0; i < count; i += 1)
        sent.push(
          (
            await sender.chat.client.sendTextMessage(
              roomId,
              `message ${String(sent.length)}`
            )
          ).event_id
        )
    }
    const lastIdOfReader = async (): Promise<string | undefined> =>
      (await who.app.messages.fetchChatView(roomId))?.messages.at(-1)?.id
    await waitFor(async () => (await lastIdOfReader()) === sent.at(-1))

    // The laptop falls asleep: its sync requests fail. One message releases
    // the request it had sent, the next ones are never reached
    const offline = cutSyncOf(who.chat.client.getAccessToken() ?? '')
    try {
      await send(1)
      await waitFor(async () => (await lastIdOfReader()) === sent.at(-1))
      await send(MISSED)
    } finally {
      offline.restore()
    }
    await waitFor(async () => (await lastIdOfReader()) === sent.at(-1))

    // The reader scrolls up, page after page, to the first message
    for (let page = 0; page < 6; page += 1) {
      const view = await who.app.messages.fetchChatView(roomId)
      if (!view?.hasOlderMessages) break
      expect(
        await who.app.messages.loadOlderMessages(roomId, 'pointer')
      ).toEqual({ ok: true })
    }
    return ((await who.app.messages.fetchChatView(roomId))?.messages ?? [])
      .map(message => message.id)
      .filter(id => sent.includes(id))
  }

  const sendBefore = async (roomId: string, sent: string[]): Promise<void> => {
    for (let i = 0; i < BEFORE; i += 1)
      sent.push(
        (
          await sender.chat.client.sendTextMessage(
            roomId,
            `message ${String(sent.length)}`
          )
        ).event_id
      )
  }

  it('lists every message in the order they were sent, once, after the older pages', async () => {
    const roomId = await makeSharedRoom(sender, reader, false)
    const sent: string[] = []
    await sendBefore(roomId, sent)

    const shown = await sleepThenScrollUp(roomId, sent, reader)

    const doubles = shown.filter((id, i) => shown.indexOf(id) !== i)
    expect(doubles).toEqual([])
    expect(shown).toEqual(sent)
  }, 180_000)

  it('lists every message once, in the order sent, for a reader who came after the first 40', async () => {
    // Joins after the 40 messages: holds 21-40, not the creation of the room
    const late = await startUser(`gaplate${RUN}`)
    try {
      const roomId = (
        await sender.chat.client.createRoom(
          buildCreateRoomOptions({
            name: 'Late',
            topic: '',
            kind: 'discussion',
            parentSpaceId: null
          })
        )
      ).room_id
      await waitFor(() => Promise.resolve(!!sender.chat.client.getRoom(roomId)))
      const sent: string[] = []
      await sendBefore(roomId, sent)
      await sender.chat.client.invite(
        roomId,
        late.chat.client.getUserId() ?? ''
      )
      await late.chat.client.joinRoom(roomId)
      await waitFor(() => Promise.resolve(!!late.chat.client.getRoom(roomId)))

      const shown = await sleepThenScrollUp(roomId, sent, late)

      const doubles = shown.filter((id, i) => shown.indexOf(id) !== i)
      expect(doubles).toEqual([])
      expect(shown).toEqual(sent)
    } finally {
      late.chat.stop()
    }
  }, 180_000)
})
