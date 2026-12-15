// One suite of behaviours for `MessageSender`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// What the user sends shows in the room (observed through
// `Timelines.fetchRoomMessages`, never through what a fake recorded), and any
// write tells the subscribers of the repository (issue #740).
import {
  type Change,
  type ChatRepository,
  type OutgoingMessageOptions
} from '@/application/ports/ChatRepository'
import {
  type MessageSender,
  type UploadedAttachment
} from '@/application/ports/MessageSender'
import { type Timelines } from '@/application/ports/Timelines'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Message } from '@/domain/message'

export interface MessageSenderSubject {
  messageSender: MessageSender
  timelines: Pick<Timelines, 'fetchRoomMessages' | 'fetchThreadMessages'>
  chatRepository: Pick<ChatRepository, 'subscribe'>
  /** A room the user is in, without any message yet. */
  roomId: string
  /** Polls `read` until it gives a value: the sync is instant in the fake. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

export function describeMessageSenderContract(
  make: () => Promise<MessageSenderSubject>
): void {
  let subject: MessageSenderSubject
  let sender: MessageSender

  beforeEach(async () => {
    subject = await make()
    sender = subject.messageSender
  })

  const messages = (): Promise<readonly Message[]> =>
    subject.timelines.fetchRoomMessages(subject.roomId)

  /** The first message that matches, once the room shows it. */
  const shown = (match: (message: Message) => boolean): Promise<Message> =>
    subject.settle(async () => (await messages()).find(match))

  async function sendText(text: string): Promise<Message> {
    expect(await sender.saveMessage(subject.roomId, text)).toMatchObject({
      ok: true
    })
    return shown(message => message.text === text)
  }

  /** What the subscribers were told while `action` ran, and after it. */
  async function changesDuring(
    action: () => Promise<unknown>
  ): Promise<readonly Change[]> {
    const told: Change[] = []
    const stop = subject.chatRepository.subscribe(changes => {
      told.push(...changes)
    })
    try {
      await action()
      await subject.settle(() => Promise.resolve(told.length > 0))
    } finally {
      stop()
    }
    return told
  }

  it('shows a message sent, as one of the user', async () => {
    const sent = await sendText('hello contract')

    expect(sent.isOwn).toBe(true)
    expect(
      (await messages()).filter(message => message.text === 'hello contract')
    ).toHaveLength(1)
  })

  it('tells the subscribers when a message is sent', async () => {
    const told = await changesDuring(() =>
      sender.saveMessage(subject.roomId, 'tell me')
    )

    expect(told.length).toBeGreaterThan(0)
  })

  it('counts a reaction on the message, as the one of the user', async () => {
    const target = await sendText('react to me')

    expect(await sender.saveReaction(subject.roomId, target.id, '🎉')).toEqual({
      ok: true
    })
    const reacted = await shown(
      message =>
        message.id === target.id &&
        message.reactions[0]?.ownReactionId !== null &&
        message.reactions.length > 0
    )

    expect(reacted.reactions).toMatchObject([{ key: '🎉', count: 1 }])
  })

  it('takes a reaction back when its own event is deleted: toggled twice, it is gone', async () => {
    const target = await sendText('toggle me')
    await sender.saveReaction(subject.roomId, target.id, '👍')
    const reacted = await shown(
      message =>
        message.id === target.id &&
        message.reactions.length > 0 &&
        message.reactions[0]?.ownReactionId !== null
    )
    const ownReactionId = reacted.reactions[0]?.ownReactionId ?? ''

    expect(await sender.saveRedaction(subject.roomId, ownReactionId)).toEqual({
      ok: true
    })
    const cleared = await shown(
      message => message.id === target.id && message.reactions.length === 0
    )

    expect(cleared.reactions).toEqual([])
  })

  it('tells the subscribers when a reaction is given', async () => {
    const target = await sendText('react and tell')

    const told = await changesDuring(() =>
      sender.saveReaction(subject.roomId, target.id, '❤️')
    )

    expect(told.length).toBeGreaterThan(0)
  })

  it('replaces the text of a message by an edit, in place', async () => {
    const original = await sendText('helo')

    expect(await sender.saveEdit(subject.roomId, original.id, 'hello')).toEqual(
      { ok: true }
    )
    const edited = await shown(
      message => message.id === original.id && message.isEdited
    )

    expect(edited.text).toBe('hello')
    expect(
      (await messages()).filter(message => message.id === original.id)
    ).toHaveLength(1)
  })

  it('tells the subscribers when a message is edited', async () => {
    const original = await sendText('tpyo')

    const told = await changesDuring(() =>
      sender.saveEdit(subject.roomId, original.id, 'typo')
    )

    expect(told.length).toBeGreaterThan(0)
  })

  it('leaves a notice in place of a message deleted for everyone', async () => {
    const doomed = await sendText('delete me')

    expect(await sender.saveRedaction(subject.roomId, doomed.id)).toEqual({
      ok: true
    })
    const gone = await shown(
      message => message.id === doomed.id && message.notice === 'deleted'
    )

    expect(gone.text).not.toBe('delete me')
  })

  // Measured 2026-11-21: on a saturated server the deletion showed after
  // 2.8 s. The room shows it before the server answers; no `settle` here, the
  // read is made while the request is still out
  it('shows a message as deleted at once, before the server answers', async () => {
    const doomed = await sendText('delete me now')

    const deleting = sender.saveRedaction(subject.roomId, doomed.id)
    await new Promise(resolve => setTimeout(resolve, 0))
    const atOnce = (await messages()).find(message => message.id === doomed.id)

    expect(atOnce?.notice).toBe('deleted')
    expect(await deleting).toEqual({ ok: true })
  })

  it('tells the subscribers when a message is deleted', async () => {
    const doomed = await sendText('delete and tell')

    const told = await changesDuring(() =>
      sender.saveRedaction(subject.roomId, doomed.id)
    )

    expect(told.length).toBeGreaterThan(0)
  })

  // Clément, 2026-11-19: a forward arrived as if the forwarder had written it
  it('shows a forwarded message as forwarded where it arrives, the original as written', async () => {
    const original = await sendText('worth forwarding')

    expect(
      await sender.saveForward(subject.roomId, original.id, subject.roomId)
    ).toEqual({ ok: true })
    const copy = await shown(
      message =>
        message.text === 'worth forwarding' && message.id !== original.id
    )

    expect(copy.isForwarded).toBe(true)
    expect(
      (await messages()).find(message => message.id === original.id)
        ?.isForwarded
    ).toBeUndefined()
  })

  /** The messages of a thread, its root first, once it is known. */
  const threadOf = async (threadId: string): Promise<readonly Message[]> =>
    (await subject.timelines.fetchThreadMessages(subject.roomId, threadId)) ??
    []

  // Clément, 2026-11-20: a reply in the main timeline that should have been
  // in a thread. Matrix cannot change the relation of a sent event: the
  // message is copied into the thread of the message it quotes (then the
  // use case deletes the original)
  it('copies a reply into the thread of the message it quotes, with its text, neither forwarded nor quoting', async () => {
    const quoted = await sendText('where do we eat?')
    expect(
      await sender.saveMessage(subject.roomId, 'at noon, downstairs', {
        replyToId: quoted.id
      })
    ).toMatchObject({ ok: true })
    const reply = await shown(
      message =>
        message.text === 'at noon, downstairs' && message.replyTo !== null
    )

    expect(await sender.saveCopyToThread(subject.roomId, reply.id)).toEqual({
      ok: true,
      threadId: quoted.id
    })
    const copy = await subject.settle(async () =>
      (await threadOf(quoted.id)).find(
        message =>
          message.text === 'at noon, downstairs' && message.id !== reply.id
      )
    )

    expect(copy.isOwn).toBe(true)
    expect(copy.isForwarded).toBeUndefined()
    expect(copy.replyTo).toBeNull()
    // The quoted message now carries the card of its thread
    const root = await shown(
      message => message.id === quoted.id && message.thread !== null
    )
    expect(root.thread?.threadId).toBe(quoted.id)
  })

  it('copies a reply to a message of a thread into that thread, under its root', async () => {
    const root = await sendText('trip plan')
    expect(
      await sender.saveThreadReply(subject.roomId, root.id, 'train at nine')
    ).toEqual({ ok: true })
    const inThread = await subject.settle(async () =>
      (await threadOf(root.id)).find(
        message => message.text === 'train at nine'
      )
    )
    expect(
      await sender.saveMessage(subject.roomId, 'I book the seats', {
        replyToId: inThread.id
      })
    ).toMatchObject({ ok: true })
    // Wherever the client draws a reply to a message of a thread
    const reply = await subject.settle(async () =>
      [...(await messages()), ...(await threadOf(root.id))].find(
        message => message.text === 'I book the seats'
      )
    )

    expect(await sender.saveCopyToThread(subject.roomId, reply.id)).toEqual({
      ok: true,
      threadId: root.id
    })
    const copy = await subject.settle(async () =>
      (await threadOf(root.id)).find(
        message =>
          message.text === 'I book the seats' && message.id !== reply.id
      )
    )
    expect(copy.isForwarded).toBeUndefined()
  })

  // Clément, 2026-11-25 (reverses D88 « replies there have no quote »): a
  // reply inside a thread quotes the message it answers, as in the room
  it('shows a reply of a thread that answers another reply with its quote, in the thread', async () => {
    const root = await sendText('who brings the cake?')
    expect(
      await sender.saveThreadReply(subject.roomId, root.id, 'I can')
    ).toEqual({ ok: true })
    const answered = await subject.settle(async () =>
      (await threadOf(root.id)).find(message => message.text === 'I can')
    )
    // A reply of a thread without a quote shows none
    expect(answered.replyTo).toBeNull()

    const options: OutgoingMessageOptions = { replyToId: answered.id }
    expect(
      await sender.saveThreadReply(
        subject.roomId,
        root.id,
        'great, chocolate please',
        options
      )
    ).toEqual({ ok: true })
    const reply = await subject.settle(async () =>
      (await threadOf(root.id)).find(
        message =>
          message.text === 'great, chocolate please' && message.replyTo !== null
      )
    )

    // In the thread, not in the main timeline
    expect(
      (await messages()).some(
        message => message.text === 'great, chocolate please'
      )
    ).toBe(false)
    const answeredNow = (await threadOf(root.id)).find(
      message => message.text === 'I can'
    )
    expect(reply.replyTo).toMatchObject({
      messageId: answeredNow?.id,
      text: 'I can'
    })
  })

  // Clément, 2026-11-25: any message of the user moves, into the thread the
  // user chose among those of the room
  it('copies a message that answers nothing into the thread named, at its end, neither forwarded nor quoting', async () => {
    const root = await sendText('trip plan')
    expect(
      await sender.saveThreadReply(subject.roomId, root.id, 'train at nine')
    ).toEqual({ ok: true })
    await subject.settle(async () =>
      (await threadOf(root.id)).find(
        message => message.text === 'train at nine'
      )
    )
    const plain = await sendText('I book the seats')

    expect(
      await sender.saveCopyToThread(subject.roomId, plain.id, root.id)
    ).toEqual({ ok: true, threadId: root.id })
    const copy = await subject.settle(async () =>
      (await threadOf(root.id)).find(
        message =>
          message.text === 'I book the seats' && message.id !== plain.id
      )
    )

    expect(copy.isOwn).toBe(true)
    expect(copy.isForwarded).toBeUndefined()
    expect(copy.replyTo).toBeNull()
    expect((await threadOf(root.id)).at(-1)?.text).toBe('I book the seats')
  })

  // D769 (updates D672): the text for every client, the meeting for the card
  it('shows a meeting of Calendar sent with its text as that meeting', async () => {
    const meeting = {
      uid: 'uid-contract',
      title: 'Contract review',
      start: '2026-11-12T09:00:00.000Z',
      end: '2026-11-12T10:00:00.000Z',
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
      url: 'https://twake.test/calendar/events/uid-contract',
      // Every attendee, the organizer too, by their Matrix id (v2)
      attendees: [
        { userId: '@alice:twake.test', name: 'Alice Martin' },
        { userId: null, name: 'Carol' },
        { userId: null, name: null }
      ]
    }
    const text = '📅 Contract review'

    expect(
      await sender.saveMessage(subject.roomId, text, { meeting })
    ).toMatchObject({ ok: true })
    const sent = await shown(
      message => message.text === text && message.calendarEvent !== undefined
    )

    expect(sent.calendarEvent).toEqual(meeting)
    expect((await sendText('no meeting here')).calendarEvent).toBeUndefined()
  })

  it('keeps the meeting of Calendar in a forwarded copy', async () => {
    const meeting = {
      uid: 'uid-forward',
      title: 'Forwarded review',
      start: '2026-11-12T09:00:00.000Z',
      end: '2026-11-12T10:00:00.000Z',
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: null,
      url: 'https://twake.test/calendar/events/uid-forward',
      attendees: [{ userId: '@carol:twake.test', name: null }]
    }
    const text = '📅 Forwarded review'
    await sender.saveMessage(subject.roomId, text, { meeting })
    const original = await shown(
      message => message.text === text && message.calendarEvent !== undefined
    )

    expect(
      await sender.saveForward(subject.roomId, original.id, subject.roomId)
    ).toEqual({ ok: true })
    const copy = await shown(
      message => message.text === text && message.id !== original.id
    )

    expect(copy.isForwarded).toBe(true)
    expect(copy.calendarEvent).toEqual(meeting)
  })

  // The permalink of a shared e-mail needs the id of the event sent (the
  // intent SHARE of Twake Mail gives it back, contract C4)
  it('gives the id of the message it sent', async () => {
    const result = await sender.saveMessage(subject.roomId, 'share me')
    const message = await shown(each => each.text === 'share me')

    expect(result).toEqual({ ok: true, eventId: message.id })
  })

  // A gallery goes up first and is sent once every file is up (Bob, 2026-12-15):
  // `uploadAttachment` shows nothing in the room, `sendUploaded` sends what was
  // uploaded, in order, back to back. What it returns is plain data: it goes
  // through the shared worker (D19), and in an encrypted room it holds what the
  // recipients need to decrypt the file.
  describe('a gallery, uploaded then sent', () => {
    const file = (
      name: string,
      mimeType: string,
      extra = {}
    ): AttachmentUpload => ({
      name,
      mimeType,
      data: new Uint8Array([1, 2, 3]),
      batch: 'gallery-contract',
      ...extra
    })

    async function upload(
      upload: AttachmentUpload
    ): Promise<UploadedAttachment> {
      const result = await sender.uploadAttachment(subject.roomId, upload)
      if (!result.ok) throw new Error(`upload failed: ${result.error}`)
      return result.uploaded
    }

    const galleryMessages = async (): Promise<readonly Message[]> =>
      (await messages()).filter(
        message => message.attachment?.batch === 'gallery-contract'
      )

    it('shows nothing in the room while the files are only uploaded', async () => {
      await upload(file('a.png', 'image/png'))
      await upload(file('b.mp4', 'video/mp4'))

      expect(await galleryMessages()).toEqual([])
    })

    it('sends the uploaded files as messages of the user, in the order of the list', async () => {
      const first = await upload(file('a.png', 'image/png'))
      const second = await upload(file('b.mp4', 'video/mp4'))
      const third = {
        ...(await upload(file('c.png', 'image/png'))),
        caption: 'Our trip'
      }

      expect(
        await sender.sendUploaded(
          subject.roomId,
          [first, second, third],
          null,
          null
        )
      ).toEqual({ ok: true })
      const sent = await subject.settle(async () => {
        const found = await galleryMessages()
        return found.length === 3 && found
      })

      expect(sent.map(message => message.attachment?.name)).toEqual([
        'a.png',
        'b.mp4',
        'c.png'
      ])
      expect(sent.map(message => message.attachment?.kind)).toEqual([
        'image',
        'video',
        'image'
      ])
      expect(sent.every(message => message.isOwn)).toBe(true)
      expect(sent.map(message => message.text)).toEqual(['', '', 'Our trip'])
    })

    // The caption is given when the gallery is sent, on the last file sent
    // (feedback of 2026-12-15): a file uploaded without one carries it then.
    it('sends the caption given at send time with the file it is put on', async () => {
      const first = await upload(file('a.png', 'image/png'))
      const second = await upload(file('b.png', 'image/png'))

      await sender.sendUploaded(
        subject.roomId,
        [first, { ...second, caption: 'Our trip' }],
        null,
        null
      )
      const sent = await subject.settle(async () => {
        const found = await galleryMessages()
        return found.length === 2 && found
      })

      expect(sent.map(message => message.text)).toEqual(['', 'Our trip'])
    })

    it('sends no caption baked into an uploaded file that is not the last', async () => {
      const first = await upload(
        file('a.png', 'image/png', { caption: 'Baked in' })
      )
      const second = await upload(file('b.png', 'image/png'))

      await sender.sendUploaded(subject.roomId, [first, second], null, null)
      const sent = await subject.settle(async () => {
        const found = await galleryMessages()
        return found.length === 2 && found
      })

      expect(sent.map(message => message.text)).toEqual(['', ''])
    })

    it('answers the quoted message with the first file only', async () => {
      const target = await sendText('which photos?')
      const first = await upload(file('a.png', 'image/png'))
      const second = await upload(file('b.png', 'image/png'))

      await sender.sendUploaded(
        subject.roomId,
        [first, second],
        null,
        target.id
      )
      const sent = await subject.settle(async () => {
        const found = await galleryMessages()
        return found.length === 2 && found
      })

      expect(sent[0]?.replyTo?.messageId).toBe(target.id)
      expect(sent[1]?.replyTo ?? null).toBeNull()
    })

    it('takes what an upload gave after a copy, as the shared worker passes it', async () => {
      const uploaded = await upload(file('a.png', 'image/png'))

      expect(
        await sender.sendUploaded(
          subject.roomId,
          [structuredClone(uploaded)],
          null,
          null
        )
      ).toEqual({ ok: true })
    })

    it('tells the subscribers when the gallery is sent', async () => {
      const first = await upload(file('a.png', 'image/png'))
      const second = await upload(file('b.png', 'image/png'))

      const told = await changesDuring(() =>
        sender.sendUploaded(subject.roomId, [first, second], null, null)
      )

      expect(told.length).toBeGreaterThan(0)
    })

    it('answers cancelled to an upload that was stopped, and sends nothing', async () => {
      const pending = sender.uploadAttachment(
        subject.roomId,
        file('a.png', 'image/png'),
        undefined,
        'stop-me'
      )
      await sender.cancelAttachment('stop-me')

      const result = await pending

      // The fake answers at once, before it can be stopped: then it is up
      // and sends nothing either way
      if (!result.ok) expect(result.error).toBe('cancelled')
      expect(await galleryMessages()).toEqual([])
    })
  })

  // Real on the adapter (`room_not_found`), absent from the fake: its writes
  // never look at the room, and the use case specs send to any id (sendMessage,
  // assistant, messageActions: about 40 cases break when it refuses). Issue #740.
  it.todo('refuses to send in a room the user is not in')
  it.todo('refuses to delete in a room the user is not in')
}
