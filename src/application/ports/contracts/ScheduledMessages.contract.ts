// One suite of behaviours for `ScheduledMessages`, run against the in-memory
// fake (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// A scheduled message is a delayed event of the homeserver (MSC4140, issue
// #1185): the server keeps it and sends it at its time, so the list is the
// server's, one for the account and every room, and nothing is kept on the
// device. Nothing is edited in place: a message is added, cancelled or sent
// now.
import { type ScheduledMessages } from '@/application/ports/ScheduledMessages'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

const HOUR = 3_600_000

export interface ScheduledMessagesSubject {
  /** The port of the user under test, on this device. */
  port: ScheduledMessages
  /** The same account on another device: nothing shared but the server. */
  otherDevice: ScheduledMessages
  /** Two rooms in the clear the user is in. */
  roomId: string
  otherRoomId: string
  /** An encrypted room the user is in. */
  encryptedRoomId: string
  /** Polls `read` until it gives a value: the fake answers at once. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

export function describeScheduledMessagesContract(
  make: () => Promise<ScheduledMessagesSubject>
): void {
  let subject: ScheduledMessagesSubject
  let port: ScheduledMessages

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  const inAnHour = (): number => Date.now() + HOUR

  async function schedule(
    roomId: string,
    text: string,
    sendAt = inAnHour()
  ): Promise<string> {
    const result = await port.saveScheduledMessage(roomId, text, sendAt)
    if (!result.ok) throw new Error(`Not scheduled: ${result.error}`)
    return result.id
  }

  const listed = (id: string): Promise<ScheduledMessage> =>
    subject.settle(async () =>
      (await port.fetchScheduledMessages()).find(message => message.id === id)
    )

  const isGone = (id: string): Promise<true> =>
    subject.settle(async () =>
      (await port.fetchScheduledMessages()).every(message => message.id !== id)
    )

  it('says the homeserver can schedule', async () => {
    expect(await port.fetchCanSchedule()).toBe(true)
  })

  it('lists nothing for an account that scheduled nothing', async () => {
    expect(await port.fetchScheduledMessages()).toEqual([])
  })

  it('lists a scheduled message with its room, its text and its moment', async () => {
    const sendAt = inAnHour()

    const id = await schedule(subject.roomId, 'see you at nine', sendAt)
    const message = await listed(id)

    expect(message).toMatchObject({
      id,
      roomId: subject.roomId,
      text: 'see you at nine',
      replyToId: null
    })
    // The server counts the delay from when it took the request
    expect(Math.abs(message.sendAt - sendAt)).toBeLessThan(5000)
  })

  it('keeps the message it answers', async () => {
    const result = await port.saveScheduledMessage(
      subject.roomId,
      'yes',
      inAnHour(),
      { replyToId: '$question' }
    )
    if (!result.ok) throw new Error(result.error)

    expect((await listed(result.id)).replyToId).toBe('$question')
  })

  it('keeps the people the text names', async () => {
    const result = await port.saveScheduledMessage(
      subject.roomId,
      'ready Bob?',
      inAnHour(),
      { mentions: [{ userId: '@bob:localhost', name: 'Bob' }] }
    )
    if (!result.ok) throw new Error(result.error)

    const { mentions } = await listed(result.id)

    expect(mentions.map(mention => mention.userId)).toEqual(['@bob:localhost'])
  })

  it('keeps one list for the account: the messages of every room', async () => {
    const first = await schedule(subject.roomId, 'here')
    const second = await schedule(subject.otherRoomId, 'there')

    expect((await listed(first)).roomId).toBe(subject.roomId)
    expect((await listed(second)).roomId).toBe(subject.otherRoomId)
  })

  it('reads the list from the server: another device of the account sees it', async () => {
    const id = await schedule(subject.roomId, 'from my laptop')

    const elsewhere = await subject.settle(async () =>
      (await subject.otherDevice.fetchScheduledMessages()).find(
        message => message.id === id
      )
    )

    expect(elsewhere.text).toBe('from my laptop')
  })

  it('cancels a scheduled message: it leaves the list', async () => {
    const id = await schedule(subject.roomId, 'never mind')
    const kept = await schedule(subject.roomId, 'still due')

    expect(await port.cancelScheduledMessage(id)).toEqual({ ok: true })

    await isGone(id)
    expect((await listed(kept)).text).toBe('still due')
  })

  it('sends a scheduled message now: it leaves the list', async () => {
    const id = await schedule(subject.roomId, 'right away')

    expect(await port.sendScheduledMessageNow(id)).toEqual({ ok: true })

    await isGone(id)
  })

  it('fails to cancel or send a message that is no longer scheduled', async () => {
    const id = await schedule(subject.roomId, 'once')
    await port.cancelScheduledMessage(id)
    await isGone(id)

    expect(await port.cancelScheduledMessage(id)).toMatchObject({ ok: false })
    expect(await port.sendScheduledMessageNow(id)).toMatchObject({ ok: false })
  })

  it('never changes a message in place: scheduling again adds a second one', async () => {
    const first = await schedule(subject.roomId, 'draft')
    const second = await schedule(subject.roomId, 'draft, corrected')

    expect(second).not.toBe(first)
    expect((await listed(first)).text).toBe('draft')
    expect((await listed(second)).text).toBe('draft, corrected')
  })

  it('refuses an encrypted room, and schedules nothing there', async () => {
    const result = await port.saveScheduledMessage(
      subject.encryptedRoomId,
      'secret',
      inAnHour()
    )

    expect(result).toEqual({ ok: false, error: 'encrypted_room' })
    expect(await port.fetchScheduledMessages()).toEqual([])
  })
}
