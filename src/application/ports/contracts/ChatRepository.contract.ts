// One suite of behaviours for `ChatRepository`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// What the user pins shows in the pins of the room, the last pinned first,
// and the subscribers are told (issue #740). Messages are made through
// `MessageSender`, which has its own suite.
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type Timelines } from '@/application/ports/Timelines'

export interface ChatRepositorySubject {
  chatRepository: ChatRepository
  messageSender: MessageSender
  timelines: Pick<Timelines, 'fetchRoomMessages'>
  /** A room the user owns, with no message and no pin yet. */
  roomId: string
  /** Polls `read` until it gives a value: the sync is instant in the fake. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

export function describeChatRepositoryContract(
  make: () => Promise<ChatRepositorySubject>
): void {
  let subject: ChatRepositorySubject
  let port: ChatRepository

  beforeEach(async () => {
    subject = await make()
    port = subject.chatRepository
  })

  async function sendText(text: string): Promise<string> {
    await subject.messageSender.saveMessage(subject.roomId, text)
    const sent = await subject.settle(async () =>
      (await subject.timelines.fetchRoomMessages(subject.roomId)).find(
        message => message.text === text
      )
    )
    return sent.id
  }

  const pinnedIds = async (): Promise<string[]> =>
    (await port.fetchPins(subject.roomId)).messages.map(message => message.id)

  it('has no pin in a new room, and lets its owner pin', async () => {
    const pins = await port.fetchPins(subject.roomId)

    expect(pins.messages).toEqual([])
    expect(pins.canChange).toBe(true)
  })

  it('pins messages, the last pinned first', async () => {
    const first = await sendText('first pin')
    const second = await sendText('second pin')

    expect(await port.savePinned(subject.roomId, [first], true)).toEqual({
      ok: true
    })
    expect(await port.savePinned(subject.roomId, [second], true)).toEqual({
      ok: true
    })

    await subject.settle(async () => (await pinnedIds()).length === 2)
    expect(await pinnedIds()).toEqual([second, first])
  })

  it('unpins a message and keeps the others', async () => {
    const first = await sendText('stays pinned')
    const second = await sendText('gets unpinned')
    await port.savePinned(subject.roomId, [first, second], true)
    await subject.settle(async () => (await pinnedIds()).length === 2)

    expect(await port.savePinned(subject.roomId, [second], false)).toEqual({
      ok: true
    })

    await subject.settle(async () => (await pinnedIds()).length === 1)
    expect(await pinnedIds()).toEqual([first])
  })

  it('tells the subscribers when a message is pinned', async () => {
    const id = await sendText('pin and tell')
    let told = 0
    const stop = port.subscribe(() => {
      told += 1
    })
    try {
      await port.savePinned(subject.roomId, [id], true)
      await subject.settle(() => Promise.resolve(told > 0))
    } finally {
      stop()
    }

    expect(told).toBeGreaterThan(0)
  })

  it('stops telling a listener that unsubscribed', async () => {
    let told = 0
    port.subscribe(() => {
      told += 1
    })()

    await sendText('nobody listens')

    expect(told).toBe(0)
  })
}
