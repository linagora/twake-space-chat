// Clément, 2026-11-20: a reply in the main timeline that should have been in
// a thread. Matrix cannot change the relation of a sent event, so « Move to
// thread » copies the message into the thread of the message it quotes (the
// root of its thread when that message is itself in one), then deletes the
// original for everyone. A copy that fails deletes nothing and leaves no
// failed copy to retry; a deletion that fails after the copy says so
// distinctly (`original_kept`), the copy staying in the thread.
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts, type ChatPorts } from '@/test/fakes/chatPorts'

import { makeMoveToThread } from './moveToThread'

const ROOM = '!a'
const REPLY_TEXT = 'at noon, downstairs'

const question = aMessage({
  id: '$q',
  senderId: '@bob:t',
  senderName: 'Bob',
  text: 'where do we eat?',
  sentAt: 1
})

/** A reply of the user to `quotedId`, in the main timeline. */
const replyTo = (quotedId: string, quotedText: string): Message =>
  aMessage({
    id: '$m',
    senderId: '@me:test',
    senderName: 'Me',
    text: REPLY_TEXT,
    isOwn: true,
    sentAt: 2,
    replyTo: {
      messageId: quotedId,
      senderName: 'Bob',
      senderId: '@bob:t',
      text: quotedText
    }
  })

type Deps = ChatPorts<InMemoryChatRepository> & { analytics: InMemoryAnalytics }

const setup = (
  messages: Message[] = [question, replyTo('$q', question.text)]
): Deps => ({
  ...chatPorts(new InMemoryChatRepository({ messages: { [ROOM]: messages } })),
  analytics: new InMemoryAnalytics()
})

const move = (deps: Deps): ReturnType<ReturnType<typeof makeMoveToThread>> =>
  makeMoveToThread(deps)(ROOM, '$m', 'pointer')

/** The message `$m` of the main timeline, as the room now shows it. */
const original = async (deps: Deps): Promise<Message | undefined> =>
  (await deps.timelines.fetchRoomMessages(ROOM)).find(m => m.id === '$m')

const thread = async (
  deps: Deps,
  threadId: string
): Promise<readonly Message[]> =>
  (await deps.timelines.fetchThreadMessages(ROOM, threadId)) ?? []

describe('moveToThread', () => {
  it('copies the reply into the thread of the message it quotes, then deletes the original for everyone', async () => {
    const deps = setup()

    const result = await move(deps)

    expect(result).toEqual({ ok: true, threadId: '$q' })
    expect((await thread(deps, '$q')).map(m => m.text)).toContain(REPLY_TEXT)
    expect((await original(deps))?.notice).toBe('deleted')
  })

  it('deletes the original only once its copy is in the thread', async () => {
    const deps = setup()
    const deleteMessage = deps.messageSender.saveRedaction.bind(
      deps.messageSender
    )
    let threadWhenDeleted: readonly string[] = []
    jest
      .spyOn(deps.messageSender, 'saveRedaction')
      .mockImplementation(async (roomId, eventId, reason) => {
        threadWhenDeleted = (await thread(deps, '$q')).map(m => m.text)
        return deleteMessage(roomId, eventId, reason)
      })

    await move(deps)

    expect(threadWhenDeleted).toContain(REPLY_TEXT)
  })

  it('moves a reply to a message of a thread into that thread, under its root', async () => {
    const root = aMessage({ id: '$root', text: 'trip plan', sentAt: 0 })
    const inThread = aMessage({ id: '$t', text: 'train at nine', sentAt: 1 })
    const deps = setup([root, replyTo('$t', inThread.text)])
    deps.chatRepository.seedThread('$root', [root, inThread])

    const result = await move(deps)

    expect(result).toEqual({ ok: true, threadId: '$root' })
    expect((await thread(deps, '$root')).map(m => m.text)).toEqual([
      'trip plan',
      'train at nine',
      REPLY_TEXT
    ])
    expect(await deps.timelines.fetchThreadMessages(ROOM, '$t')).toBeNull()
  })

  it('deletes nothing when the copy fails, and leaves no failed copy to retry', async () => {
    const deps = setup()
    deps.chatRepository.failSendingWith('request_failed')

    const result = await move(deps)

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(deps.chatRepository.redactions).toEqual([])
    expect(await original(deps)).toMatchObject({
      text: REPLY_TEXT,
      notice: null
    })
    expect(await thread(deps, '$q')).toEqual([])
    expect(
      (await deps.timelines.fetchRoomMessages(ROOM)).filter(
        m => m.sendStatus !== 'sent'
      )
    ).toEqual([])
  })

  it('refuses a quoted message that cannot root a thread, before sending or deleting anything', async () => {
    const deps = setup()
    deps.chatRepository.cannotRootThread.add('$q')

    const result = await move(deps)

    expect(result).toEqual({ ok: false, error: 'cannot_thread' })
    expect(deps.chatRepository.redactions).toEqual([])
    expect(await thread(deps, '$q')).toEqual([])
    expect((await original(deps))?.notice).toBeNull()
  })

  it('says the original was kept when it cannot be deleted, the copy staying in the thread', async () => {
    const deps = setup()
    deps.chatRepository.failRedactingWith('request_failed')

    const result = await move(deps)

    expect(result).toMatchObject({ ok: false, error: 'original_kept' })
    expect((await thread(deps, '$q')).map(m => m.text)).toContain(REPLY_TEXT)
    expect((await original(deps))?.notice).toBeNull()
  })

  // Clément, 2026-11-20: the item stays offered until the deletion lands, so
  // the menu may be opened and clicked again meanwhile.
  describe('a second click while the move is under way', () => {
    it('copies once and deletes once, both clicks answered with the same result', async () => {
      const deps = setup()
      const moveToThread = makeMoveToThread(deps)

      const [first, second] = await Promise.all([
        moveToThread(ROOM, '$m', 'pointer'),
        moveToThread(ROOM, '$m', 'pointer')
      ])

      expect(
        (await thread(deps, '$q')).filter(m => m.text === REPLY_TEXT)
      ).toHaveLength(1)
      expect(deps.chatRepository.redactions).toEqual([
        { roomId: ROOM, eventId: '$m' }
      ])
      expect(first).toEqual({ ok: true, threadId: '$q' })
      expect(second).toEqual(first)
    })

    it('copies again on a retry once the failed move has ended', async () => {
      const deps = setup()
      const moveToThread = makeMoveToThread(deps)
      deps.chatRepository.failSendingWith('request_failed')
      expect(await moveToThread(ROOM, '$m', 'pointer')).toMatchObject({
        ok: false
      })
      deps.chatRepository.failSendingWith(null)

      const retry = await moveToThread(ROOM, '$m', 'pointer')

      expect(retry).toEqual({ ok: true, threadId: '$q' })
      expect(
        (await thread(deps, '$q')).filter(m => m.text === REPLY_TEXT)
      ).toHaveLength(1)
      expect(deps.chatRepository.redactions).toHaveLength(1)
    })

    it('still moves another message moved at the same time', async () => {
      const other = aMessage({
        ...replyTo('$q', question.text),
        id: '$m2',
        text: 'or at one',
        sentAt: 3
      })
      const deps = setup([question, replyTo('$q', question.text), other])
      const moveToThread = makeMoveToThread(deps)

      await Promise.all([
        moveToThread(ROOM, '$m', 'pointer'),
        moveToThread(ROOM, '$m2', 'pointer')
      ])

      expect((await thread(deps, '$q')).map(m => m.text)).toEqual(
        expect.arrayContaining([REPLY_TEXT, 'or at one'])
      )
      expect(deps.chatRepository.redactions.map(r => r.eventId).sort()).toEqual(
        ['$m', '$m2']
      )
    })
  })

  // Clément, 2026-11-25: any message of the user may move, into a thread
  // chosen in a dialog among those of the room
  describe('into a thread the user chose', () => {
    const plain = aMessage({
      id: '$m',
      senderId: '@me:test',
      senderName: 'Me',
      text: REPLY_TEXT,
      isOwn: true,
      sentAt: 3
    })
    const tripRoot = aMessage({ id: '$root', text: 'trip plan', sentAt: 1 })
    const train = aMessage({ id: '$t', text: 'train at nine', sentAt: 2 })

    const setupWithThread = (moving: Message = plain): Deps => {
      const deps = setup([tripRoot, moving])
      deps.chatRepository.seedThread('$root', [tripRoot, train])
      return deps
    }

    const moveInto = (
      deps: Deps,
      threadId: string
    ): ReturnType<ReturnType<typeof makeMoveToThread>> =>
      makeMoveToThread(deps)(ROOM, '$m', 'pointer', threadId)

    it('copies a message that answers nothing at the end of that thread, then deletes the original', async () => {
      const deps = setupWithThread()

      const result = await moveInto(deps, '$root')

      expect(result).toEqual({ ok: true, threadId: '$root' })
      expect((await thread(deps, '$root')).map(m => m.text)).toEqual([
        'trip plan',
        'train at nine',
        REPLY_TEXT
      ])
      expect((await original(deps))?.notice).toBe('deleted')
    })

    it('copies a reply into the thread chosen, not into one of the message it quotes', async () => {
      const deps = setupWithThread({
        ...replyTo('$q', ''),
        replyTo: {
          messageId: '$q',
          senderName: 'Bob',
          senderId: '@bob:t',
          text: '',
          isDeleted: true
        }
      })

      const result = await moveInto(deps, '$root')

      expect(result).toEqual({ ok: true, threadId: '$root' })
      expect((await thread(deps, '$root')).map(m => m.text)).toContain(
        REPLY_TEXT
      )
      expect(await deps.timelines.fetchThreadMessages(ROOM, '$q')).toBeNull()
    })

    it('deletes nothing when the copy into the chosen thread fails', async () => {
      const deps = setupWithThread()
      deps.chatRepository.failSendingWith('request_failed')

      const result = await moveInto(deps, '$root')

      expect(result).toEqual({ ok: false, error: 'request_failed' })
      expect(deps.chatRepository.redactions).toEqual([])
      expect((await thread(deps, '$root')).map(m => m.text)).toEqual([
        'trip plan',
        'train at nine'
      ])
      expect(await original(deps)).toMatchObject({
        text: REPLY_TEXT,
        notice: null
      })
    })

    it('says the original was kept when it cannot be deleted, the copy staying in the chosen thread', async () => {
      const deps = setupWithThread()
      deps.chatRepository.failRedactingWith('request_failed')

      const result = await moveInto(deps, '$root')

      expect(result).toEqual({
        ok: false,
        error: 'original_kept',
        threadId: '$root'
      })
      expect((await thread(deps, '$root')).map(m => m.text)).toContain(
        REPLY_TEXT
      )
    })

    it('refuses a message that answers nothing when no thread was chosen, sending and deleting nothing', async () => {
      const deps = setupWithThread()

      const result = await move(deps)

      expect(result).toEqual({ ok: false, error: 'cannot_thread' })
      expect(deps.chatRepository.redactions).toEqual([])
      expect((await thread(deps, '$root')).map(m => m.text)).toEqual([
        'trip plan',
        'train at nine'
      ])
    })

    it('tracks the move as any other, with its room and input only', async () => {
      const deps = setupWithThread()

      await moveInto(deps, '$root')

      expect(deps.analytics.events).toContainEqual({
        name: 'message_moved_to_thread',
        roomId: ROOM,
        input: 'pointer'
      })
      expect(JSON.stringify(deps.analytics.events)).not.toContain('$root')
    })
  })

  it('tracks the move with its room and input, never the text', async () => {
    const deps = setup()

    await move(deps)

    expect(deps.analytics.events).toContainEqual({
      name: 'message_moved_to_thread',
      roomId: ROOM,
      input: 'pointer'
    })
    expect(deps.analytics.events.map(event => event.name)).not.toContain(
      'message_move_to_thread_failed'
    )
    expect(JSON.stringify(deps.analytics.events)).not.toContain('downstairs')
  })

  it.each<[string, (deps: Deps) => void, string]>([
    [
      'the copy fails',
      deps => {
        deps.chatRepository.failSendingWith('request_failed')
      },
      'request_failed'
    ],
    [
      'the quoted message cannot root a thread',
      deps => {
        deps.chatRepository.cannotRootThread.add('$q')
      },
      'cannot_thread'
    ],
    [
      'the original cannot be deleted',
      deps => {
        deps.chatRepository.failRedactingWith('request_failed')
      },
      'original_kept'
    ]
  ])('tracks the failure when %s, with its code', async (_case, fail, code) => {
    const deps = setup()
    fail(deps)

    await move(deps)

    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'message_move_to_thread_failed',
      roomId: ROOM,
      errorCode: code
    })
  })
})
