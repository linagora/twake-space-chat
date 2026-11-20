import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  createClient,
  EventTimeline,
  EventType,
  MatrixClient,
  MatrixEvent,
  Room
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

/** A homeserver that accepts `PUT /rooms/:id/send/...` or refuses (the SDK retries a 500 with a delay). */
const startFakeHomeserver = async (status: number): Promise<FakeHomeserver> => {
  const sent: FakeHomeserver['sent'] = []
  const server: Server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString()
    })
    request.on('end', () => {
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

    expect(result).toEqual({ ok: true })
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
