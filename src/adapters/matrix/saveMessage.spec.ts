import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  createClient,
  EventTimeline,
  EventType,
  MatrixClient,
  MatrixEvent,
  Room,
  RoomEvent
} from 'matrix-js-sdk'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'

const ROOM_ID = '!room:twake.app'

interface FakeHomeserver {
  url: string
  sent: {
    path: string
    body: Record<string, unknown>
    auth: string | undefined
  }[]
  close: () => Promise<void>
}

/**
 * A homeserver that accepts `PUT /rooms/:id/send/...` or refuses (the SDK retries a 500 with a delay).
 * `held`: it answers nothing before this settles, as a saturated server.
 */
const startFakeHomeserver = async (
  status: number,
  held: Promise<void> = Promise.resolve()
): Promise<FakeHomeserver> => {
  const sent: FakeHomeserver['sent'] = []
  const server: Server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString()
    })
    const answer = (): void => {
      response.statusCode = status
      response.setHeader('Content-Type', 'application/json')
      if (request.method === 'PUT') {
        sent.push({
          path: request.url ?? '',
          body: JSON.parse(body) as Record<string, unknown>,
          auth: request.headers.authorization
        })
      }
      response.end(
        JSON.stringify(
          status === 200
            ? { event_id: '$sent' }
            : { errcode: 'M_FORBIDDEN', error: 'You are not allowed' }
        )
      )
    }
    request.on('end', () => {
      void held.then(answer)
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}`,
    sent,
    close: () =>
      new Promise<void>(resolve => {
        server.close(() => {
          resolve()
        })
      })
  }
}

const makeRepository = (
  homeserver: FakeHomeserver,
  room: 'absent' | 'without-state' | 'ready' = 'ready',
  // The content of a message `$m` of the user, already in the room
  original?: Record<string, unknown>
): MatrixChatRepository => {
  const client = createClient({
    baseUrl: homeserver.url,
    userId: '@me:twake.app',
    accessToken: 'syt_token'
  })
  if (room !== 'absent') {
    const clientRoom = new Room(ROOM_ID, client, '@me:twake.app')
    if (room === 'ready') {
      clientRoom
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setStateEvents([
          new MatrixEvent({
            type: EventType.RoomCreate,
            state_key: '',
            sender: '@me:twake.app',
            event_id: '$create',
            room_id: ROOM_ID,
            content: {}
          })
        ])
    }
    if (original) {
      clientRoom.getUnfilteredTimelineSet().addEventToTimeline(
        new MatrixEvent({
          type: EventType.RoomMessage,
          sender: '@me:twake.app',
          event_id: '$m',
          room_id: ROOM_ID,
          origin_server_ts: 2,
          content: original
        }),
        clientRoom.getLiveTimeline(),
        { toStartOfTimeline: false, addToState: false }
      )
    }
    client.store.storeRoom(clientRoom)
    // As for a room the sync made: the client tells what its rooms tell
    clientRoom.on(RoomEvent.Timeline, (...args) => {
      client.emit(RoomEvent.Timeline, ...args)
    })
    clientRoom.on(RoomEvent.LocalEchoUpdated, (...args) => {
      client.emit(RoomEvent.LocalEchoUpdated, ...args)
    })
    clientRoom.on(RoomEvent.Redaction, (...args) => {
      client.emit(RoomEvent.Redaction, ...args)
    })
    clientRoom.on(RoomEvent.RedactionCancelled, (...args) => {
      client.emit(RoomEvent.RedactionCancelled, ...args)
    })
  }
  const slidingSync = new SlidingSync(
    homeserver.url,
    new Map(),
    {},
    client,
    30_000
  )
  return new MatrixChatRepository(client, slidingSync)
}

/** A meeting of Twake Calendar, as « Schedule a meeting » sends it. */
const MEETING = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  // By their Matrix id, never their address (meeting card v2)
  attendees: [
    { userId: '@alice:twake.test', name: 'Alice Martin' },
    { userId: null, name: 'Carol' },
    { userId: null, name: null }
  ]
}
const MEETING_TEXT = '📅 Sprint review\nThursday, November 12, 2026'

describe('MatrixChatRepository.saveMessage', () => {
  let homeserver: FakeHomeserver

  afterEach(async () => {
    await homeserver.close()
  })

  it('sends a text message to the room with the access token', async () => {
    homeserver = await startFakeHomeserver(200)

    const result = await makeRepository(homeserver).messageSender.saveMessage(
      ROOM_ID,
      'hello'
    )

    expect(result).toMatchObject({ ok: true })
    expect(homeserver.sent).toHaveLength(1)
    expect(homeserver.sent[0]).toMatchObject({
      body: { msgtype: 'm.text', body: 'hello' },
      auth: 'Bearer syt_token'
    })
    expect(homeserver.sent[0]?.path).toContain(
      `/rooms/${encodeURIComponent(ROOM_ID)}/send/m.room.message/`
    )
  })

  it('fails without calling the server for a room the client does not know', async () => {
    homeserver = await startFakeHomeserver(200)
    // It waits a few seconds for the room to sync, then gives up
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })

    const sending = makeRepository(
      homeserver,
      'absent'
    ).messageSender.saveMessage(ROOM_ID, 'hello')
    await jest.advanceTimersByTimeAsync(10_000)
    const result = await sending
    jest.useRealTimers()

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
    expect(homeserver.sent).toEqual([])
  })

  it('does not send before the state of the room has arrived', async () => {
    homeserver = await startFakeHomeserver(200)
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })

    const sending = makeRepository(
      homeserver,
      'without-state'
    ).messageSender.saveMessage(ROOM_ID, 'hello')
    await jest.advanceTimersByTimeAsync(10_000)
    const result = await sending
    jest.useRealTimers()

    expect(result).toEqual({ ok: false, error: 'room_not_ready' })
    expect(homeserver.sent).toEqual([])
  })

  it('reports a refusal of the homeserver, and the message kept as not sent', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = makeRepository(homeserver)

    const result = await repository.messageSender.saveMessage(ROOM_ID, 'hello')
    const [unsent] = await repository.timelines.fetchRoomMessages(ROOM_ID)

    expect(unsent).toMatchObject({ text: 'hello', sendStatus: 'failed' })
    expect(result).toEqual({
      ok: false,
      error: 'request_failed',
      unsentId: unsent?.id
    })
  })

  it('sends a reply with the id of the answered message', async () => {
    homeserver = await startFakeHomeserver(200)

    await makeRepository(homeserver).messageSender.saveMessage(ROOM_ID, 'yes', {
      replyToId: '$question'
    })

    expect(homeserver.sent[0]?.body).toEqual({
      msgtype: 'm.text',
      body: 'yes',
      'm.mentions': {},
      'm.relates_to': { 'm.in_reply_to': { event_id: '$question' } }
    })
  })

  it('marks a message sent without sound, leaving its text untouched (D418)', async () => {
    homeserver = await startFakeHomeserver(200)

    await makeRepository(homeserver).messageSender.saveMessage(
      ROOM_ID,
      'quiet please',
      { isSilent: true }
    )

    expect(homeserver.sent[0]?.body).toMatchObject({
      msgtype: 'm.text',
      body: 'quiet please',
      'app.twake.chat.silent': true
    })
  })

  it('leaves no silent mark on a normal message', async () => {
    homeserver = await startFakeHomeserver(200)

    await makeRepository(homeserver).messageSender.saveMessage(ROOM_ID, 'hello')

    expect(homeserver.sent[0]?.body).not.toHaveProperty('app.twake.chat.silent')
  })

  // D769 (updates D672): the text every client reads, the card for Twake Chat
  it('sends a meeting of Calendar as its text, and the meeting beside it', async () => {
    homeserver = await startFakeHomeserver(200)

    await makeRepository(homeserver).messageSender.saveMessage(
      ROOM_ID,
      MEETING_TEXT,
      { meeting: MEETING }
    )

    expect(homeserver.sent[0]?.body).toMatchObject({
      msgtype: 'm.text',
      body: MEETING_TEXT,
      'app.twake.chat.meeting': {
        uid: 'uid-1',
        title: 'Sprint review',
        start: '2026-11-12T09:00:00Z',
        end: '2026-11-12T10:00:00Z',
        all_day: false,
        time_zone: 'Europe/Paris',
        video_conference_url: 'https://meet.twake.test/abc-defg-hij',
        url: 'https://twake.test/calendar/events/uid-1',
        attendees: [
          { user_id: '@alice:twake.test', name: 'Alice Martin' },
          { user_id: null, name: 'Carol' },
          { user_id: null, name: null }
        ]
      }
    })
    // The text of the other clients names nobody
    expect(homeserver.sent[0]?.body).toHaveProperty('body', MEETING_TEXT)
    // Every member reads the key: no address in it
    expect(JSON.stringify(homeserver.sent[0]?.body)).not.toMatch(
      /[^"@\s]+@[^"@\s]+/
    )
  })

  it('sends no meeting with a normal message', async () => {
    homeserver = await startFakeHomeserver(200)

    await makeRepository(homeserver).messageSender.saveMessage(ROOM_ID, 'hello')

    expect(homeserver.sent[0]?.body).not.toHaveProperty(
      'app.twake.chat.meeting'
    )
  })

  it('stops an upload the user cancels, and sends no message', async () => {
    homeserver = await startFakeHomeserver(200)
    // An upload that lasts until it is aborted
    jest.spyOn(MatrixClient.prototype, 'uploadContent').mockImplementation(
      (_file, options) =>
        new Promise((_resolve, reject) => {
          options?.abortController?.signal.addEventListener('abort', () => {
            reject(new Error('aborted'))
          })
        })
    )
    const { messageSender } = makeRepository(homeserver)

    const sending = messageSender.saveAttachment(
      ROOM_ID,
      { name: 'clip.mp4', mimeType: 'video/mp4', data: new Uint8Array([1]) },
      null,
      null,
      undefined,
      'upload-1'
    )
    await new Promise(resolve => setImmediate(resolve))
    await messageSender.cancelAttachment('upload-1')

    expect(await sending).toEqual({ ok: false, error: 'cancelled' })
    expect(homeserver.sent).toHaveLength(0)
    jest.restoreAllMocks()
  })
})

describe('MatrixChatRepository message actions', () => {
  let homeserver: FakeHomeserver

  afterEach(async () => {
    await homeserver.close()
  })

  it('sends an edit as a replacement of the message', async () => {
    homeserver = await startFakeHomeserver(200)

    const result = await makeRepository(homeserver).messageSender.saveEdit(
      ROOM_ID,
      '$m',
      'fixed'
    )

    expect(result).toEqual({ ok: true })
    expect(homeserver.sent[0]?.body).toEqual({
      msgtype: 'm.text',
      body: '* fixed',
      // Nobody newly named: no server guesses mentions from the body
      'm.mentions': {},
      'm.new_content': { msgtype: 'm.text', body: 'fixed', 'm.mentions': {} },
      'm.relates_to': { rel_type: 'm.replace', event_id: '$m' }
    })
  })

  it('sends a reaction as an annotation', async () => {
    homeserver = await startFakeHomeserver(200)

    await makeRepository(homeserver).messageSender.saveReaction(
      ROOM_ID,
      '$m',
      '👍'
    )

    expect(homeserver.sent[0]?.path).toContain('/send/m.reaction/')
    expect(homeserver.sent[0]?.body).toEqual({
      'm.relates_to': { rel_type: 'm.annotation', event_id: '$m', key: '👍' }
    })
  })

  it('redacts an event', async () => {
    homeserver = await startFakeHomeserver(200)

    const result = await makeRepository(homeserver).messageSender.saveRedaction(
      ROOM_ID,
      '$m'
    )

    expect(result).toEqual({ ok: true })
    expect(homeserver.sent[0]?.path).toContain('/redact/%24m/')
  })
})

describe('MatrixChatRepository local echo', () => {
  let homeserver: FakeHomeserver

  afterEach(async () => {
    await homeserver.close()
  })

  it('keeps a refused message as failed, then drops it when discarded', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = makeRepository(homeserver)

    await repository.messageSender.saveMessage(ROOM_ID, 'lost')
    const [failed] = await repository.timelines.fetchRoomMessages(ROOM_ID)
    const discarded = await repository.messageSender.saveDiscard(
      ROOM_ID,
      failed?.id ?? ''
    )
    const after = await repository.timelines.fetchRoomMessages(ROOM_ID)

    expect(failed).toMatchObject({ text: 'lost', sendStatus: 'failed' })
    expect(discarded).toEqual({ ok: true })
    expect(after).toEqual([])
  })

  // The message of the sender shows as a card from the start, never as text
  // that turns into a card once the server has it
  it('shows a meeting not on the server yet as the meeting', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = makeRepository(homeserver)

    await repository.messageSender.saveMessage(ROOM_ID, MEETING_TEXT, {
      meeting: MEETING
    })
    const [unsent] = await repository.timelines.fetchRoomMessages(ROOM_ID)

    expect(unsent).toMatchObject({
      text: MEETING_TEXT,
      sendStatus: 'failed',
      calendarEvent: MEETING
    })
  })
})

/*
 * A message deleted shows as deleted at once, before the server answers
 * (measured 2026-11-21: 2.8 s on a saturated Synapse, against 0.23 s); a
 * deletion the server refuses puts the message back, and the screen is told
 * both times. Seen through `fetchRoomMessages`, as the screen reads it.
 */
describe('MatrixChatRepository, a message deleted before the server answers', () => {
  let homeserver: FakeHomeserver
  let answer: () => void = () => undefined

  afterEach(async () => {
    answer()
    await homeserver.close()
  })

  const TEXT = { msgtype: 'm.text', body: 'delete me' }

  /** A server that answers `status` to the deletion only once `answer()` is called. */
  const heldServer = async (status: number): Promise<MatrixChatRepository> => {
    const held = new Promise<void>(resolve => {
      answer = resolve
    })
    homeserver = await startFakeHomeserver(status, held)
    return makeRepository(homeserver, 'ready', TEXT)
  }

  const messageOf = async (
    repository: MatrixChatRepository
  ): Promise<{ text: string; notice: string | null }[]> =>
    (await repository.timelines.fetchRoomMessages(ROOM_ID))
      .filter(message => message.id === '$m')
      .map(({ text, notice }) => ({ text, notice }))

  /** The room changes the subscribers are told from now on. */
  const changesOf = (repository: MatrixChatRepository): string[] => {
    const told: string[] = []
    repository.subscribe(changes => {
      told.push(...changes.map(change => change.kind))
    })
    return told
  }

  /** Lets the microtasks and the timers of the notification go by. */
  const tick = (): Promise<void> =>
    new Promise(resolve => setTimeout(resolve, 20))

  it('shows the message as deleted while the server has not answered', async () => {
    const repository = await heldServer(200)
    expect(await messageOf(repository)).toEqual([
      { text: 'delete me', notice: null }
    ])

    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()

    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])
    answer()
    expect(await deleting).toEqual({ ok: true })
    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])
  })

  it('tells the subscribers at once, without waiting for the server', async () => {
    const repository = await heldServer(200)
    const told = changesOf(repository)

    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()

    expect(told.length).toBeGreaterThan(0)
    answer()
    await deleting
  })

  it('puts the message back, as it was, when the server refuses the deletion', async () => {
    const repository = await heldServer(403)

    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()
    // Gone meanwhile: what comes back was taken away first
    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])
    answer()

    expect(await deleting).toEqual({ ok: false, error: 'request_failed' })
    expect(await messageOf(repository)).toEqual([
      { text: 'delete me', notice: null }
    ])
  })

  it('tells the subscribers when the refused message comes back', async () => {
    const repository = await heldServer(403)
    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()
    const told = changesOf(repository)

    answer()
    await deleting
    await tick()

    expect(told.length).toBeGreaterThan(0)
  })
})

/** A photo sent with a caption that names Khaled, picked in the composer. */
const CAPTIONED_PHOTO = {
  msgtype: 'm.image',
  body: 'Look Khaled',
  filename: 'photo.png',
  url: 'mxc://twake.app/photo',
  info: { mimetype: 'image/png', size: 3 },
  format: 'org.matrix.custom.html',
  formatted_body: 'Look <a href="https://matrix.to/#/@khaled:x">Khaled</a>',
  'm.mentions': { user_ids: ['@khaled:x'] }
}

/** The body of the edit the homeserver received, and its new content. */
const editOfCaption = async (
  homeserver: FakeHomeserver,
  caption: string,
  mentions?: { userId: string; name: string }[]
): Promise<{
  edit: Record<string, unknown>
  newContent: Record<string, unknown>
}> => {
  const result = await makeRepository(
    homeserver,
    'ready',
    CAPTIONED_PHOTO
  ).messageSender.saveEdit(ROOM_ID, '$m', caption, mentions)
  expect(result).toEqual({ ok: true })
  const edit = homeserver.sent[0]?.body ?? {}
  return {
    edit,
    newContent: edit['m.new_content'] as Record<string, unknown>
  }
}

/** The formatted caption with its links decoded, whatever their encoding. */
const linksOf = (content: Record<string, unknown>): string =>
  decodeURIComponent(
    typeof content.formatted_body === 'string' ? content.formatted_body : ''
  )

// The same at once, where the message is not a plain one of the room
describe('MatrixChatRepository, a reply of a thread or a corrected message deleted before the server answers', () => {
  let homeserver: FakeHomeserver
  let answer: () => void = () => undefined

  afterEach(async () => {
    answer()
    await homeserver.close()
  })

  /** A server that accepts, but only once `answer()` is called. */
  const heldServer = async (): Promise<FakeHomeserver> => {
    homeserver = await startFakeHomeserver(
      200,
      new Promise<void>(resolve => {
        answer = resolve
      })
    )
    return homeserver
  }

  const tick = (): Promise<void> =>
    new Promise(resolve => setTimeout(resolve, 20))

  it('shows a reply of a thread as deleted, in its thread, while the server has not answered', async () => {
    const repository = await repositoryHolding(await heldServer(), [
      aQuestion(),
      anEvent(
        '$m',
        ME,
        {
          msgtype: 'm.text',
          body: 'the canteen',
          'm.relates_to': { rel_type: 'm.thread', event_id: '$q' }
        },
        3
      )
    ])
    const inThread = async (): Promise<unknown> =>
      ((await repository.timelines.fetchThreadMessages(ROOM_ID, '$q')) ?? [])
        .filter(message => message.id === '$m')
        .map(({ text, notice }) => ({ text, notice }))
    expect(await inThread()).toEqual([{ text: 'the canteen', notice: null }])

    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()

    expect(await inThread()).toMatchObject([{ notice: 'deleted' }])
    answer()
    expect(await deleting).toEqual({ ok: true })
  })

  it('shows a corrected message as deleted, not its correction, while the server has not answered', async () => {
    const repository = await repositoryHolding(await heldServer(), [
      aQuestion(),
      aReply('$q'),
      itsEdit()
    ])
    const inRoom = async (): Promise<unknown> =>
      (await repository.timelines.fetchRoomMessages(ROOM_ID))
        .filter(message => message.id === '$m')
        .map(({ text, notice }) => ({ text, notice }))
    expect(await inRoom()).toMatchObject([
      { text: 'at noon, downstairs', notice: null }
    ])

    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()

    expect(await inRoom()).toMatchObject([{ notice: 'deleted' }])
    expect(JSON.stringify(await inRoom())).not.toContain('noon')
    answer()
    expect(await deleting).toEqual({ ok: true })
  })
})

/*
 * A refused deletion puts back only what it took away itself: a message
 * that someone really deleted stays deleted, whatever the server answers to
 * a second deletion.
 */
describe('MatrixChatRepository, a deletion refused for a message really deleted', () => {
  let homeserver: FakeHomeserver
  let answer: () => void = () => undefined

  afterEach(async () => {
    answer()
    await homeserver.close()
  })

  /** A server that refuses, but only once `answer()` is called. */
  const refusingServer = async (): Promise<FakeHomeserver> => {
    homeserver = await startFakeHomeserver(
      403,
      new Promise<void>(resolve => {
        answer = resolve
      })
    )
    return homeserver
  }

  /** The deletion of `$m`, as the sync brings it. */
  const itsDeletion = (): MatrixEvent =>
    new MatrixEvent({
      event_id: '$deletion',
      room_id: ROOM_ID,
      sender: BOB,
      type: EventType.RoomRedaction,
      origin_server_ts: 9,
      redacts: '$m',
      content: { redacts: '$m' }
    })

  const aMessage = (): MatrixEvent =>
    anEvent('$m', ME, { msgtype: 'm.text', body: 'delete me' }, 2)

  const messageOf = async (
    repository: MatrixChatRepository
  ): Promise<{ text: string; notice: string | null }[]> =>
    (await repository.timelines.fetchRoomMessages(ROOM_ID))
      .filter(message => message.id === '$m')
      .map(({ text, notice }) => ({ text, notice }))

  const tick = (): Promise<void> =>
    new Promise(resolve => setTimeout(resolve, 20))

  it('keeps a message already deleted as deleted when the server refuses to delete it again', async () => {
    const { repository } = await roomHolding(await refusingServer(), [
      aMessage(),
      itsDeletion()
    ])
    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])

    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    answer()

    expect(await deleting).toEqual({ ok: false, error: 'request_failed' })
    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])
  })

  it('keeps the message deleted when its real deletion came by the sync before the request failed', async () => {
    const { repository, room } = await roomHolding(await refusingServer(), [
      aMessage()
    ])
    const deleting = repository.messageSender.saveRedaction(ROOM_ID, '$m')
    await tick()
    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])

    await room.addLiveEvents([itsDeletion()], { addToState: false })
    answer()

    expect(await deleting).toEqual({ ok: false, error: 'request_failed' })
    expect(await messageOf(repository)).toMatchObject([{ notice: 'deleted' }])
  })
})

describe('MatrixChatRepository caption edit', () => {
  let homeserver: FakeHomeserver

  afterEach(async () => {
    await homeserver.close()
  })

  it('keeps the mention of a caption that still names the person', async () => {
    homeserver = await startFakeHomeserver(200)

    const { edit, newContent } = await editOfCaption(homeserver, 'Hello Khaled')

    expect(newContent).toMatchObject({
      msgtype: 'm.image',
      body: 'Hello Khaled',
      filename: 'photo.png',
      url: 'mxc://twake.app/photo',
      info: { mimetype: 'image/png', size: 3 },
      format: 'org.matrix.custom.html',
      'm.mentions': { user_ids: ['@khaled:x'] }
    })
    expect(linksOf(newContent)).toContain(
      'https://matrix.to/#/@khaled:x">Khaled</a>'
    )
    // Khaled was told by the first caption: nobody is told again
    expect(edit['m.mentions']).toEqual({})
  })

  it('links and tells a person picked while editing the caption', async () => {
    homeserver = await startFakeHomeserver(200)

    const { edit, newContent } = await editOfCaption(
      homeserver,
      'Look Khaled and Léa',
      [{ userId: '@lea:x', name: 'Léa' }]
    )

    expect(linksOf(newContent)).toContain('https://matrix.to/#/@lea:x">Léa</a>')
    expect(linksOf(newContent)).toContain(
      'https://matrix.to/#/@khaled:x">Khaled</a>'
    )
    expect(
      (newContent['m.mentions'] as { user_ids?: string[] }).user_ids
    ).toEqual(expect.arrayContaining(['@khaled:x', '@lea:x']))
    expect(edit['m.mentions']).toEqual({ user_ids: ['@lea:x'] })
  })

  it('drops the mention of a person whose name left the caption', async () => {
    homeserver = await startFakeHomeserver(200)

    const { edit, newContent } = await editOfCaption(homeserver, 'Team photo')

    expect(newContent).toMatchObject({ msgtype: 'm.image', body: 'Team photo' })
    expect(linksOf(newContent)).not.toContain('matrix.to')
    expect(newContent['m.mentions'] ?? {}).not.toHaveProperty('user_ids')
    expect(edit['m.mentions'] ?? {}).not.toHaveProperty('user_ids')
  })

  it('shows the file name again when the caption is emptied', async () => {
    homeserver = await startFakeHomeserver(200)

    const { newContent } = await editOfCaption(homeserver, '')

    expect(newContent).toMatchObject({ msgtype: 'm.image', body: 'photo.png' })
    expect(newContent).not.toHaveProperty('formatted_body')
  })
})

// Clément, 2026-11-20: « Move to thread ». An edit may not change the
// relation of a sent event: the reply is copied, as it reads now, into the
// thread of the message it quotes, as a reply of that thread. Its quote, its
// reply fallback and its mentions stay behind (nobody is told twice), and it
// is no forward: the user wrote it.
const BOB = '@bob:twake.app'
const ME = '@me:twake.app'

const anEvent = (
  eventId: string,
  sender: string,
  content: Record<string, unknown>,
  ts: number
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content
  })

// Made anew for each case: the SDK hangs its threads on the event itself
const aQuestion = (): MatrixEvent =>
  anEvent('$q', BOB, { msgtype: 'm.text', body: 'where do we eat?' }, 1)

/** A reply of the user to `quotedId`, as older clients write it: with its fallback. */
const aReply = (
  quotedId: string,
  extra: Record<string, unknown> = {}
): MatrixEvent =>
  anEvent(
    '$m',
    ME,
    {
      msgtype: 'm.text',
      body: `> <${BOB}> where do we eat?\n\nat noen, downstairs`,
      format: 'org.matrix.custom.html',
      formatted_body: `<mx-reply><blockquote><a href="https://matrix.to/#/${BOB}">Bob</a><br>where do we eat?</blockquote></mx-reply>at <b>noen</b>, downstairs`,
      'm.mentions': { user_ids: [BOB] },
      'm.relates_to': { 'm.in_reply_to': { event_id: quotedId } },
      ...extra
    },
    5
  )

/** Its correction: the text the copy carries. */
const itsEdit = (): MatrixEvent =>
  anEvent(
    '$m-edit',
    ME,
    {
      msgtype: 'm.text',
      body: '* at noon, downstairs',
      'm.new_content': {
        msgtype: 'm.text',
        body: 'at noon, downstairs',
        format: 'org.matrix.custom.html',
        formatted_body: 'at <b>noon</b>, downstairs',
        'm.mentions': { user_ids: [BOB] }
      },
      'm.relates_to': { rel_type: 'm.replace', event_id: '$m' }
    },
    6
  )

/** A room of the user, its state there, threads on, holding these events. */
const roomHolding = async (
  homeserver: FakeHomeserver,
  events: MatrixEvent[],
  { withState = true }: { withState?: boolean } = {}
): Promise<{ repository: MatrixChatRepository; room: Room }> => {
  const client = createClient({
    baseUrl: homeserver.url,
    userId: ME,
    accessToken: 'syt_token'
  })
  // What startClient({ threadSupport: true }) sets, without a sync
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  if (withState)
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setStateEvents([
        new MatrixEvent({
          type: EventType.RoomCreate,
          state_key: '',
          sender: ME,
          event_id: '$create',
          room_id: ROOM_ID,
          content: {}
        })
      ])
  await room.addLiveEvents(events, { addToState: false })
  client.store.storeRoom(room)
  return {
    repository: new MatrixChatRepository(
      client,
      new SlidingSync(homeserver.url, new Map(), {}, client, 30_000)
    ),
    room
  }
}

const repositoryHolding = async (
  ...args: Parameters<typeof roomHolding>
): Promise<MatrixChatRepository> => (await roomHolding(...args)).repository

/** The content of the one event the homeserver received. */
const copySent = (homeserver: FakeHomeserver): Record<string, unknown> => {
  expect(homeserver.sent).toHaveLength(1)
  return homeserver.sent[0]?.body ?? {}
}

/** The copy answers in the thread `rootId`: a reply of the thread, no quote. */
const expectThreadReplyOf = (
  content: Record<string, unknown>,
  rootId: string
): void => {
  const relation = (content['m.relates_to'] ?? {}) as Record<string, unknown>
  expect(relation).toMatchObject({ rel_type: 'm.thread', event_id: rootId })
  // A thread may carry a fallback for clients without threads, never a quote
  const quotes =
    relation['m.in_reply_to'] !== undefined && relation.is_falling_back !== true
  expect(quotes).toBe(false)
}

describe('MatrixChatRepository.saveCopyToThread', () => {
  let homeserver: FakeHomeserver

  afterEach(async () => {
    await homeserver.close()
  })

  it('sends the latest text of a corrected reply into the thread of the message it quotes', async () => {
    homeserver = await startFakeHomeserver(200)
    const { messageSender } = await repositoryHolding(homeserver, [
      aQuestion(),
      aReply('$q'),
      itsEdit()
    ])

    const result = await messageSender.saveCopyToThread(ROOM_ID, '$m')

    expect(result).toEqual({ ok: true, threadId: '$q' })
    const content = copySent(homeserver)
    expect(homeserver.sent[0]?.path).toContain('/send/m.room.message/')
    expect(content).toMatchObject({
      msgtype: 'm.text',
      body: 'at noon, downstairs',
      formatted_body: 'at <b>noon</b>, downstairs'
    })
    expectThreadReplyOf(content, '$q')
    // A copy, not a correction
    expect(content).not.toHaveProperty('m.new_content')
  })

  it('leaves the quote of the reply behind: no reply fallback, in the text or the HTML', async () => {
    homeserver = await startFakeHomeserver(200)
    const { messageSender } = await repositoryHolding(homeserver, [
      aQuestion(),
      aReply('$q')
    ])

    await messageSender.saveCopyToThread(ROOM_ID, '$m')

    const content = copySent(homeserver)
    expect(content.body).toBe('at noen, downstairs')
    expect(content.formatted_body).toBe('at <b>noen</b>, downstairs')
    expectThreadReplyOf(content, '$q')
  })

  it('tells nobody again: the mentions of the reply are dropped', async () => {
    homeserver = await startFakeHomeserver(200)
    const { messageSender } = await repositoryHolding(homeserver, [
      aQuestion(),
      aReply('$q'),
      itsEdit()
    ])

    await messageSender.saveCopyToThread(ROOM_ID, '$m')

    expect(copySent(homeserver)['m.mentions']).toEqual({})
  })

  it('marks the copy as no forward: the user wrote it', async () => {
    homeserver = await startFakeHomeserver(200)
    const { messageSender } = await repositoryHolding(homeserver, [
      aQuestion(),
      aReply('$q')
    ])

    await messageSender.saveCopyToThread(ROOM_ID, '$m')

    const content = copySent(homeserver)
    for (const key of [
      'app.twake.chat.forwarded',
      'm.forwarded',
      'com.famedly.app.forwarded'
    ]) {
      expect(content).not.toHaveProperty([key])
    }
  })

  it('sends the copy of a reply to a message of a thread under the root of that thread', async () => {
    homeserver = await startFakeHomeserver(200)
    const { messageSender } = await repositoryHolding(homeserver, [
      anEvent('$root', BOB, { msgtype: 'm.text', body: 'trip plan' }, 1),
      anEvent(
        '$t',
        BOB,
        {
          msgtype: 'm.text',
          body: 'train at nine',
          'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
        },
        2
      ),
      aReply('$t')
    ])

    const result = await messageSender.saveCopyToThread(ROOM_ID, '$m')

    expect(result).toEqual({ ok: true, threadId: '$root' })
    expectThreadReplyOf(copySent(homeserver), '$root')
  })

  it('refuses, sending nothing, when the quoted message carries another relation and cannot root a thread', async () => {
    homeserver = await startFakeHomeserver(200)
    const { messageSender } = await repositoryHolding(homeserver, [
      anEvent('$x', BOB, { msgtype: 'm.text', body: 'agenda' }, 1),
      anEvent(
        '$q',
        BOB,
        {
          msgtype: 'm.text',
          body: 'see the agenda',
          'm.relates_to': { rel_type: 'm.reference', event_id: '$x' }
        },
        2
      ),
      aReply('$q')
    ])

    const result = await messageSender.saveCopyToThread(ROOM_ID, '$m')

    expect(result).toEqual({ ok: false, error: 'cannot_thread' })
    expect(homeserver.sent).toEqual([])
  })

  it('leaves no failed copy to retry when the server refuses it', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = await repositoryHolding(homeserver, [
      aQuestion(),
      aReply('$q')
    ])

    const result = await repository.messageSender.saveCopyToThread(
      ROOM_ID,
      '$m'
    )

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    const shown = [
      ...(await repository.timelines.fetchRoomMessages(ROOM_ID)),
      ...((await repository.timelines.fetchThreadMessages(ROOM_ID, '$q')) ?? [])
    ]
    expect(shown.filter(message => message.sendStatus !== 'sent')).toEqual([])
    // The original is untouched: nothing is deleted when the copy failed
    expect(shown.find(message => message.id === '$m')?.notice).toBeNull()
  })

  // An encrypted room: `m.relates_to` stays in the clear wrapper (spec,
  // « Mixing relations and encryption »), the decrypted content of a sender
  // that follows it carries none. The screen offers the move from the
  // wrapper (`replyEventId`).
  it('moves an encrypted reply, whose quote is only in the clear wrapper, into the thread of the message it quotes', async () => {
    homeserver = await startFakeHomeserver(200)
    const reply = anEvent(
      '$m',
      ME,
      { msgtype: 'm.text', body: 'at noon, downstairs' },
      5
    )
    reply.makeEncrypted(
      EventType.RoomMessageEncrypted,
      {
        algorithm: 'm.megolm.v1.aes-sha2',
        ciphertext: 'secret',
        'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } }
      },
      'sender-curve25519-key',
      'sender-ed25519-key'
    )
    // The room is left without its m.room.encryption state: this faux client
    // has no crypto to encrypt the copy, and only the reading of the reply is
    // at stake here
    const { messageSender } = await repositoryHolding(homeserver, [
      aQuestion(),
      reply
    ])

    const result = await messageSender.saveCopyToThread(ROOM_ID, '$m')

    expect(result).toEqual({ ok: true, threadId: '$q' })
    const content = copySent(homeserver)
    expect(content).toMatchObject({
      msgtype: 'm.text',
      body: 'at noon, downstairs'
    })
    expectThreadReplyOf(content, '$q')
  })

  it('leaves no failed copy in a thread that already exists when the server refuses it', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = await repositoryHolding(homeserver, [
      aQuestion(),
      anEvent(
        '$t1',
        BOB,
        {
          msgtype: 'm.text',
          body: 'the canteen?',
          'm.relates_to': { rel_type: 'm.thread', event_id: '$q' }
        },
        3
      ),
      aReply('$q')
    ])
    const threadIds = async (): Promise<string[]> =>
      (
        (await repository.timelines.fetchThreadMessages(ROOM_ID, '$q')) ?? []
      ).map(message => message.id)
    const before = await threadIds()
    // The thread is there: the echo of the copy goes into it
    expect(before).toContain('$t1')

    const result = await repository.messageSender.saveCopyToThread(
      ROOM_ID,
      '$m'
    )

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(await threadIds()).toEqual(before)
    const shown = [
      ...(await repository.timelines.fetchRoomMessages(ROOM_ID)),
      ...((await repository.timelines.fetchThreadMessages(ROOM_ID, '$q')) ?? [])
    ]
    expect(shown.filter(message => message.sendStatus !== 'sent')).toEqual([])
  })

  // An open thread window reads the thread again when the repository tells
  // it something changed: told nothing once the refused copy is taken away,
  // it keeps showing that copy.
  it('tells the subscribers when a refused copy is taken out of a thread that already exists', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = await repositoryHolding(homeserver, [
      aQuestion(),
      anEvent(
        '$t1',
        BOB,
        {
          msgtype: 'm.text',
          body: 'the canteen?',
          'm.relates_to': { rel_type: 'm.thread', event_id: '$q' }
        },
        3
      ),
      aReply('$q')
    ])
    const threadIds = async (): Promise<string[]> =>
      (
        (await repository.timelines.fetchThreadMessages(ROOM_ID, '$q')) ?? []
      ).map(message => message.id)
    const before = await threadIds()
    // What the open thread window shows: read again at each notification
    let shown: Promise<string[]> = Promise.resolve(before)
    let told = 0
    const stop = repository.subscribe(() => {
      told += 1
      shown = threadIds()
    })

    try {
      const result = await repository.messageSender.saveCopyToThread(
        ROOM_ID,
        '$m'
      )
      expect(result).toEqual({ ok: false, error: 'request_failed' })
      // Let a notification queued by the removal reach the window
      await new Promise(resolve => setImmediate(resolve))
    } finally {
      stop()
    }

    expect(told).toBeGreaterThan(0)
    expect(await shown).toEqual(before)
  })

  it('answers, sending nothing, when the room has no state yet and no copy was made', async () => {
    homeserver = await startFakeHomeserver(200)
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    const { messageSender } = await repositoryHolding(
      homeserver,
      [aQuestion(), aReply('$q')],
      { withState: false }
    )

    const moving = messageSender.saveCopyToThread(ROOM_ID, '$m')
    await jest.advanceTimersByTimeAsync(10_000)
    const result = await moving
    jest.useRealTimers()

    expect(result).toEqual({ ok: false, error: 'room_not_ready' })
    expect(homeserver.sent).toEqual([])
  })

  it('keeps an earlier failed message of the user to retry when the move fails after it', async () => {
    homeserver = await startFakeHomeserver(403)
    const repository = await repositoryHolding(homeserver, [
      aQuestion(),
      aReply('$q')
    ])
    await repository.messageSender.saveMessage(ROOM_ID, 'still to send')

    const result = await repository.messageSender.saveCopyToThread(
      ROOM_ID,
      '$m'
    )

    expect(result).toMatchObject({ ok: false })
    const shown = [
      ...(await repository.timelines.fetchRoomMessages(ROOM_ID)),
      ...((await repository.timelines.fetchThreadMessages(ROOM_ID, '$q')) ?? [])
    ]
    expect(
      shown
        .filter(message => message.sendStatus !== 'sent')
        .map(message => message.text)
    ).toEqual(['still to send'])
  })

  const { url: _link, ...PHOTO_WITHOUT_LINK } = CAPTIONED_PHOTO
  it.each([
    ['a link', CAPTIONED_PHOTO],
    [
      'an encrypted file',
      {
        ...PHOTO_WITHOUT_LINK,
        file: {
          url: 'mxc://twake.app/secret-photo',
          key: {
            kty: 'oct',
            alg: 'A256CTR',
            k: 'key',
            key_ops: ['decrypt'],
            ext: true
          },
          iv: 'iv',
          hashes: { sha256: 'hash' },
          v: 'v2'
        }
      }
    ]
  ])(
    'moves a captioned photo as it is, its file given by %s, without the quote',
    async (_source, photo: Record<string, unknown>) => {
      homeserver = await startFakeHomeserver(200)
      const { messageSender } = await repositoryHolding(homeserver, [
        aQuestion(),
        aReply('$q', photo)
      ])

      const result = await messageSender.saveCopyToThread(ROOM_ID, '$m')

      expect(result).toEqual({ ok: true, threadId: '$q' })
      const content = copySent(homeserver)
      // Type, file, its info, its name and the caption as they were
      expect(content).toMatchObject({ ...photo, 'm.mentions': {} })
      expect(content.body).toBe('Look Khaled')
      expectThreadReplyOf(content, '$q')
    }
  )

  // Clément, 2026-11-25: any message of the user moves, into the thread the
  // user chose among those of the room
  describe('into the thread named', () => {
    const aRoot = (): MatrixEvent =>
      anEvent('$root', BOB, { msgtype: 'm.text', body: 'trip plan' }, 2)

    it('sends a message that answers nothing into that thread, telling nobody again', async () => {
      homeserver = await startFakeHomeserver(200)
      const { messageSender } = await repositoryHolding(homeserver, [
        aRoot(),
        anEvent(
          '$m',
          ME,
          {
            msgtype: 'm.text',
            body: 'Bob, I book the seats',
            'm.mentions': { user_ids: [BOB] }
          },
          5
        )
      ])

      const result = await messageSender.saveCopyToThread(
        ROOM_ID,
        '$m',
        '$root'
      )

      expect(result).toEqual({ ok: true, threadId: '$root' })
      const content = copySent(homeserver)
      expect(content).toMatchObject({
        msgtype: 'm.text',
        body: 'Bob, I book the seats',
        'm.mentions': {}
      })
      expectThreadReplyOf(content, '$root')
    })

    it('sends a reply into that thread rather than the one of the message it quotes, without the quote', async () => {
      homeserver = await startFakeHomeserver(200)
      const { messageSender } = await repositoryHolding(homeserver, [
        aQuestion(),
        aRoot(),
        aReply('$q')
      ])

      const result = await messageSender.saveCopyToThread(
        ROOM_ID,
        '$m',
        '$root'
      )

      expect(result).toEqual({ ok: true, threadId: '$root' })
      const content = copySent(homeserver)
      expect(content.body).toBe('at noen, downstairs')
      expectThreadReplyOf(content, '$root')
    })
  })
})
