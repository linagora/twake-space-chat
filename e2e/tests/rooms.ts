// A fresh room per test that writes, through the client API of the stack:
// the demo data stays as seeded, whatever the number of runs.
import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOMESERVER = 'http://127.0.0.1:8008'

async function call(
  method: string,
  path: string,
  token: string | null,
  body?: unknown
): Promise<Record<string, unknown>> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const json = (await response.json()) as Record<string, unknown>
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

/** The server ends every session of a user, as an admin or a password change does. */
export async function endAllSessions(user: string): Promise<void> {
  await call('POST', '/_matrix/client/v3/logout/all', await login(user), {})
}

export async function login(user: string): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: 'password',
    // One device for every call: a new one each time would be announced to
    // the browsers of the user as a new sign-in (D14 notice)
    device_id: 'E2E_API'
  })
  return json.access_token as string
}

let sequence = 0
async function send(
  token: string,
  roomId: string,
  body: string,
  threadId?: string
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    token,
    {
      msgtype: 'm.text',
      body,
      ...(threadId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadId }
      })
    }
  )
  return json.event_id as string
}

/**
 * A room of alice and bob named `name`, where bob said `rootText`, with
 * `replies` from bob in its thread when there are any.
 */
export async function createRoom(
  name: string,
  rootText: string,
  replies: readonly string[] = [],
  options: {
    encrypted?: boolean
    alias?: string
    roomVersion?: string
    /** Who creates the room, alice unless said. */
    owner?: string
  } = {}
): Promise<string> {
  const owner = await login(options.owner ?? 'alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', owner, {
      name,
      invite: ['@bob:localhost'],
      ...(options.alias && { room_alias_name: options.alias }),
      ...(options.roomVersion && { room_version: options.roomVersion }),
      // As the app creates rooms: everyone may join a call (phase 7), and a
      // bot may announce its commands (MSC4332)
      power_level_content_override: {
        events: {
          'org.matrix.msc3401.call.member': 0,
          'org.matrix.msc4332.commands': 0,
          'm.bot.commands': 0,
          'app.twake.chat.thread_resolved': 0
        }
      },
      // An encrypted direct conversation, as asked (D203): so is its call (D25)
      ...(options.encrypted && {
        is_direct: true,
        initial_state: [
          {
            type: 'm.room.encryption',
            state_key: '',
            content: { algorithm: 'm.megolm.v1.aes-sha2' }
          }
        ]
      })
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    bob,
    {}
  )
  const rootId = await send(bob, roomId, rootText)
  for (const reply of replies) await send(bob, roomId, reply, rootId)
  return roomId
}

/**
 * A room of alice and bob where bob said `oldText`, then `count` other
 * messages: `oldText` is further back than a page of history.
 */
export async function createRoomWithOldMessage(
  name: string,
  oldText: string,
  count: number,
  options: { encrypted?: boolean } = {}
): Promise<string> {
  const roomId = await createRoom(name, oldText, [], options)
  const bob = await login('bob')
  for (let i = 0; i < count; i++) await send(bob, roomId, `filler ${String(i)}`)
  return roomId
}

/** A room of alice alone, where she said `text`: anyone may be added. */
export async function createRoomAlone(
  name: string,
  text: string
): Promise<string> {
  const alice = await login('alice')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, { name })
  ).room_id as string
  await send(alice, roomId, text)
  return roomId
}

/** A room of alice without a message: « Congratulations on your new chat! » */
export async function createEmptyRoom(name: string): Promise<string> {
  const alice = await login('alice')
  // As the app makes one: more setup events than a sync page holds, so the
  // creation falls out of the timeline of the sync
  return (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      initial_state: Array.from({ length: 25 }, (_, index) => ({
        type: 'app.twake.chat.test_setup',
        state_key: String(index),
        content: { index }
      }))
    })
  ).room_id as string
}

/**
 * A channel of bob in the public directory of the homeserver, that alice
 * has not joined: Spotchat offers it (D42).
 */
export async function createPublicRoom(
  name: string,
  { isSpace = false, alias }: { isSpace?: boolean; alias?: string } = {}
): Promise<string> {
  const bob = await login('bob')
  return (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      preset: 'public_chat',
      visibility: 'public',
      ...(alias && { room_alias_name: alias }),
      ...(isSpace ? { creation_content: { type: 'm.space' } } : {})
    })
  ).room_id as string
}

/** A public room of bob that the directory does not list, with a topic. */
export async function bobUnlistedRoom(
  name: string,
  topic: string
): Promise<string> {
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      topic,
      preset: 'public_chat'
    })
  ).room_id as string
  await send(bob, roomId, `Welcome to ${name}`)
  return roomId
}

/** A channel of alice in the directory that one joins on approval (knock). */
export async function aliceKnockRoom(name: string): Promise<string> {
  return (
    await call('POST', '/_matrix/client/v3/createRoom', await login('alice'), {
      name,
      preset: 'public_chat',
      visibility: 'public',
      initial_state: [
        { type: 'm.room.join_rules', content: { join_rule: 'knock' } }
      ]
    })
  ).room_id as string
}

/** A public channel of bob that alice has joined: she may leave and rejoin it. */
export async function alicePublicRoom(name: string): Promise<string> {
  const roomId = await createPublicRoom(name)
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    await login('alice'),
    {}
  )
  return roomId
}

/** A public room that only alice is in. */
export async function alicePublicRoomAlone(name: string): Promise<string> {
  const alice = await login('alice')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      preset: 'public_chat'
    })
  ).room_id as string
  await send(alice, roomId, 'Hello')
  return roomId
}

/** The names of the rooms of the public directory matching `term`. */
export async function publicRoomNames(term: string): Promise<string[]> {
  const bob = await login('bob')
  const { chunk } = (await call('POST', '/_matrix/client/v3/publicRooms', bob, {
    filter: { generic_search_term: term }
  })) as { chunk: { name?: string }[] }
  return chunk.map(room => room.name ?? '')
}

/**
 * Bob announces commands in the room, as a bot does (MSC4332, unstable
 * prefix): the composer offers them after « / ».
 */
export async function bobAnnouncesCommands(
  roomId: string,
  commands: readonly { syntax: string; description: string }[]
): Promise<void> {
  const bob = await login('bob')
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/org.matrix.msc4332.commands/${encodeURIComponent('@bob:localhost')}`,
    bob,
    {
      commands: commands.map(command => ({
        syntax: command.syntax,
        description: { 'm.text': [{ body: command.description }] }
      }))
    }
  )
}

/**
 * A user asks a yes/no question, marked as the harness of the assistant marks
 * it; `extra` is what the harness adds for a meeting.
 */
export async function strangerAsks(
  token: string,
  roomId: string,
  text: string,
  extra: Record<string, unknown> = {}
): Promise<void> {
  sequence += 1
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    token,
    {
      msgtype: 'm.text',
      body: text,
      'app.twake.assistant.question': {
        id: `question${String(Date.now())}`,
        expires_ts: Date.now() + 60 * 60 * 1000,
        ...extra
      }
    }
  )
}

/** The content of the last message of the room, as `token` reads it. */
export async function lastContentAs(
  token: string,
  roomId: string
): Promise<Record<string, unknown>> {
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    token
  )
  const [event] = page.chunk as { content: Record<string, unknown> }[]
  return event?.content ?? {}
}

/** The last message of the room as bob reads it, with its whole content. */
export async function bobReadsLastContent(
  roomId: string
): Promise<Record<string, unknown>> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    bob
  )
  const [event] = page.chunk as { content: Record<string, unknown> }[]
  return event?.content ?? {}
}

/** Bob reads the room up to its last event, as his client would say. */
export async function bobReadsUpToLast(roomId: string): Promise<void> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    bob
  )
  const [event] = page.chunk as { event_id: string }[]
  if (!event) throw new Error(`No event in ${roomId}`)
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(event.event_id)}`,
    bob,
    {}
  )
}

/** Alice read the room up to its last event, on another device of hers. */
export async function aliceReadsUpToLast(roomId: string): Promise<void> {
  const alice = await login('alice')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    alice
  )
  const [event] = page.chunk as { event_id: string }[]
  if (!event) throw new Error(`No event in ${roomId}`)
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(event.event_id)}`,
    alice,
    { thread_id: 'main' }
  )
}

/** Alice hears of the room's messages only when mentioned (« Mentions only »). */
export async function aliceHearsMentionsOnly(roomId: string): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/pushrules/global/room/${encodeURIComponent(roomId)}`,
    await login('alice'),
    { actions: [] }
  )
}

/** Bob types in the room for `timeoutMs`, as his client would say. */
export async function bobTypes(
  roomId: string,
  timeoutMs = 30_000
): Promise<void> {
  const bob = await login('bob')
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/typing/${encodeURIComponent('@bob:localhost')}`,
    bob,
    { typing: true, timeout: timeoutMs }
  )
}

/**
 * The id of the room of alice named `name` (the demo data): the room list
 * shows the most recent rooms first, and the tests keep adding rooms.
 */
export async function findRoomId(
  name: string,
  user = 'alice'
): Promise<string> {
  const token = await login(user)
  const { joined_rooms: rooms } = (await call(
    'GET',
    '/_matrix/client/v3/joined_rooms',
    token
  )) as { joined_rooms: string[] }
  for (const roomId of rooms) {
    const response = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.name`,
      { headers: { authorization: `Bearer ${token}` } }
    )
    if (!response.ok) continue
    const { name: roomName } = (await response.json()) as { name?: string }
    if (roomName === name) return roomId
  }
  throw new Error(`No room named ${name}`)
}

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

/**
 * Bob waits for an invitation to the room named `name`, joins it and returns
 * its id: what his own client would do.
 */
export async function bobJoinsInvitedRoom(name: string): Promise<string> {
  const bob = await login('bob')
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const sync = await call('GET', '/_matrix/client/v3/sync?timeout=0', bob)
    const invites = ((sync.rooms as Record<string, unknown> | undefined)
      ?.invite ?? {}) as Record<
      string,
      {
        invite_state?: {
          events?: { type: string; content: { name?: string } }[]
        }
      }
    >
    const roomId = Object.entries(invites).find(([, room]) =>
      room.invite_state?.events?.some(
        event => event.type === 'm.room.name' && event.content.name === name
      )
    )?.[0]
    if (roomId) {
      await call(
        'POST',
        `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
        bob,
        {}
      )
      return roomId
    }
    await pause(1000)
  }
  throw new Error(`No invitation to ${name} for bob`)
}

/** Alice invites bob to the room, which he joins: what his client would do. */
export async function aliceInvitesBob(roomId: string): Promise<void> {
  const alice = await login('alice')
  const bob = await login('bob')
  const id = encodeURIComponent(roomId)
  await call('POST', `/_matrix/client/v3/rooms/${id}/invite`, alice, {
    user_id: '@bob:localhost'
  })
  await call('POST', `/_matrix/client/v3/join/${id}`, bob, {})
}

/** The `type` of the `m.room.create` of the room, as bob reads it. */
export async function bobReadsRoomType(roomId: string): Promise<string | null> {
  const bob = await login('bob')
  const create = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.create`,
    bob
  )
  return typeof create.type === 'string' ? create.type : null
}

/** Bob sends an event of `type` in the room; its id. */
export async function bobSends(
  roomId: string,
  type: string,
  content: Record<string, unknown>
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/${type}/e2e${String(Date.now())}${String(sequence)}`,
    await login('bob'),
    content
  )
  return json.event_id as string
}

/** Bob sends a poll as Element does (MSC3381, unstable names); its id. */
export async function bobStartsPoll(
  roomId: string,
  question: string,
  answers: readonly string[]
): Promise<string> {
  return bobSends(roomId, 'org.matrix.msc3381.poll.start', {
    'org.matrix.msc3381.poll.start': {
      question: { 'org.matrix.msc1767.text': question },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
      answers: answers.map((text, index) => ({
        id: `answer${String(index)}`,
        'org.matrix.msc1767.text': text
      }))
    },
    'org.matrix.msc1767.text': question
  })
}

/**
 * Bob asks a yes/no question, marked as the harness of the assistant marks
 * it (`app.twake.assistant.question`), open until `expiresTs`; its id.
 */
export async function bobAsks(
  roomId: string,
  text: string,
  expiresTs = Date.now() + 60 * 60 * 1000,
  // What the harness adds to the mark of a proposed meeting
  extra: Record<string, unknown> = {}
): Promise<string> {
  return bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: text,
    'app.twake.assistant.question': {
      id: `question${String(Date.now())}`,
      expires_ts: expiresTs,
      ...extra
    }
  })
}

/**
 * Bob announces a meeting of Twake Calendar as « Schedule a meeting » does
 * (D769): its text for every client, the meeting under
 * `app.twake.chat.meeting` for the card of Twake Chat. Its id.
 */
export async function bobAnnouncesMeeting(
  roomId: string,
  text: string,
  meeting: Record<string, unknown>
): Promise<string> {
  return bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: text,
    'app.twake.chat.meeting': meeting
  })
}

/** The last poll of the room, as bob reads it: its id and its answer ids. */
export async function bobReadsLastPoll(
  roomId: string
): Promise<{ pollId: string; answerIds: string[] }> {
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=20`,
    await login('bob')
  )
  const starts = (
    page.chunk as {
      event_id: string
      type: string
      content: Record<string, { answers?: { id: string }[] } | undefined>
    }[]
  ).filter(event => event.type === 'org.matrix.msc3381.poll.start')
  // The answers of its last edit, the id of the poll itself
  const latest = starts[0]
  const poll = starts.find(event => !('m.relates_to' in event.content))
  if (!latest || !poll) throw new Error(`No poll in ${roomId}`)
  return {
    pollId: poll.event_id,
    answerIds: (
      latest.content['org.matrix.msc3381.poll.start']?.answers ?? []
    ).map(answer => answer.id)
  }
}

/** Bob picks an answer of a poll. */
export async function bobVotes(
  roomId: string,
  pollId: string,
  answerId: string
): Promise<void> {
  await bobSends(roomId, 'org.matrix.msc3381.poll.response', {
    'm.relates_to': { rel_type: 'm.reference', event_id: pollId },
    'org.matrix.msc3381.poll.response': { answers: [answerId] }
  })
}

/** Bob lets anyone see his e-mail address in ToM, as his settings would. */
export async function bobShowsHisEmail(
  visibility: 'private' | 'public' = 'public'
): Promise<void> {
  const response = await fetch(
    `http://127.0.0.1:3001/_twake/v1/user_info/${encodeURIComponent('@bob:localhost')}/visibility`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await login('bob')}`
      },
      body: JSON.stringify({
        visibility,
        visible_fields: visibility === 'public' ? ['email'] : []
      })
    }
  )
  if (!response.ok) throw new Error(`visibility ${String(response.status)}`)
}

/** What ToM says of who sees the e-mail and phone of alice (D78). */
export async function aliceReadsVisibility(): Promise<string> {
  const response = await fetch(
    `http://127.0.0.1:3001/_twake/v1/user_info/${encodeURIComponent('@alice:localhost')}/visibility`,
    { headers: { authorization: `Bearer ${await login('alice')}` } }
  )
  const body = (await response.json()) as { visibility?: string }
  return body.visibility ?? ''
}

/** Bob writes his status (D54), as his client would. */
export async function bobSetsStatus(text: string): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/presence/${encodeURIComponent('@bob:localhost')}/status`,
    await login('bob'),
    { presence: 'online', status_msg: text }
  )
}

/** The status of a person as bob reads it; empty when none. */
export async function bobReadsStatusOf(userId: string): Promise<string> {
  const json = await call(
    'GET',
    `/_matrix/client/v3/presence/${encodeURIComponent(userId)}/status`,
    await login('bob')
  )
  return typeof json.status_msg === 'string' ? json.status_msg : ''
}

/** Bob writes in the room; the id of his message. */
export async function bobSays(
  roomId: string,
  text: string,
  threadId?: string
): Promise<string> {
  return send(await login('bob'), roomId, text, threadId)
}

/** Bob sends the old VoIP invite of Element Web (`m.call.invite`). */
export async function bobSendsLegacyCallInvite(roomId: string): Promise<void> {
  sequence += 1
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.call.invite/e2e${String(Date.now())}${String(sequence)}`,
    await login('bob'),
    {
      call_id: `legacy${String(Date.now())}`,
      lifetime: 60000,
      version: '1',
      offer: { type: 'offer', sdp: 'v=0' }
    }
  )
}

/** Alice writes in the room; the id of her message. */
export async function aliceSays(
  roomId: string,
  text: string,
  threadId?: string
): Promise<string> {
  return send(await login('alice'), roomId, text, threadId)
}

/** Alice writes a formatted message (its HTML beside the text); its id. */
export async function aliceSaysFormatted(
  roomId: string,
  text: string,
  html: string
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    await login('alice'),
    {
      msgtype: 'm.text',
      body: text,
      format: 'org.matrix.custom.html',
      formatted_body: html
    }
  )
  return json.event_id as string
}

/** The stranger of `createRoomWithStranger` reacts to a message. */
export async function strangerReacts(
  strangerId: string,
  roomId: string,
  eventId: string,
  key: string
): Promise<void> {
  sequence += 1
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.reaction/e2e${String(Date.now())}${String(sequence)}`,
    await login(strangerId.slice(1).split(':')[0]),
    { 'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key } }
  )
}

/** Alice, who created the room, pins these messages. */
export async function alicePins(
  roomId: string,
  eventIds: readonly string[]
): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.pinned_events/`,
    await login('alice'),
    { pinned: eventIds }
  )
}

/**
 * A room of alice and bob where bob said `pinText`, then `count` other
 * messages (`filler 0` …), and alice pinned the first: a pin far back, out
 * of reach of any page of history. The id of the pinned message.
 */
export async function createRoomWithPinFarBack(
  name: string,
  pinText: string,
  count: number
): Promise<{ roomId: string; pinnedId: string }> {
  const roomId = await createRoom(name, `hello ${name}`)
  const bob = await login('bob')
  const pinnedId = await send(bob, roomId, pinText)
  for (let i = 0; i < count; i++) await send(bob, roomId, `filler ${String(i)}`)
  await alicePins(roomId, [pinnedId])
  return { roomId, pinnedId }
}

/** Bob opens the thread of a call in the room, as the app does (D105). */
export async function bobOpensCallThread(
  roomId: string,
  body: string
): Promise<string> {
  return bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body,
    'app.twake.chat.call_thread': {}
  })
}

/** Bob sends a megolm event no device holds the session of: it stays undecryptable. */
export async function bobSaysUndecryptable(roomId: string): Promise<string> {
  return bobSends(roomId, 'm.room.encrypted', {
    algorithm: 'm.megolm.v1.aes-sha2',
    ciphertext: 'AwgAEnA',
    device_id: 'NOSUCHDEVICE',
    sender_key: 'nosuchsenderkey',
    session_id: 'nosuchsession'
  })
}

/** Bob reacts to a message with `key`. */
export async function bobReacts(
  roomId: string,
  eventId: string,
  key: string
): Promise<void> {
  await bobSends(roomId, 'm.reaction', {
    'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key }
  })
}

/** Bob deletes (redacts) one of his messages. */
export async function bobDeletes(
  roomId: string,
  eventId: string
): Promise<void> {
  sequence += 1
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/redact/${encodeURIComponent(eventId)}/e2e${String(Date.now())}${String(sequence)}`,
    await login('bob'),
    {}
  )
}

/** Bob answers a message of the room; the id of his answer. */
export async function bobReplies(
  roomId: string,
  eventId: string,
  text: string
): Promise<string> {
  return bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: text,
    'm.relates_to': { 'm.in_reply_to': { event_id: eventId } }
  })
}

/**
 * `user` writes a formatted message that names people by their matrix.to
 * links, as the clients send mentions (pills); the id of the message.
 */
export async function saysMentioning(
  user: 'alice' | 'bob',
  roomId: string,
  text: string,
  mentioned: readonly string[]
): Promise<string> {
  sequence += 1
  const link = (localpart: string): string =>
    `<a href="https://matrix.to/#/${encodeURIComponent(`@${localpart}:localhost`)}">${localpart}</a>`
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    await login(user),
    {
      msgtype: 'm.text',
      body: `${mentioned.join(' ')} ${text}`,
      format: 'org.matrix.custom.html',
      formatted_body: `${mentioned.map(link).join(' ')} ${text}`,
      'm.mentions': {
        user_ids: mentioned.map(localpart => `@${localpart}:localhost`)
      }
    }
  )
  return json.event_id as string
}

/** Bob names alice (or `user`) in the room, as a mention (m.mentions). */
export async function bobMentionsAlice(
  roomId: string,
  text: string,
  user = 'alice'
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    await login('bob'),
    {
      msgtype: 'm.text',
      body: text,
      'm.mentions': { user_ids: [`@${user}:localhost`] }
    }
  )
  return json.event_id as string
}

/**
 * Bob names everyone (`m.mentions.room`), in plain text or, with `html`, in
 * formatted text; with `mentions: false` he leaves `m.mentions` out, as an
 * older client does.
 */
export async function bobMentionsRoom(
  roomId: string,
  body: string,
  { html, mentions = true }: { html?: string; mentions?: boolean } = {}
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    await login('bob'),
    {
      msgtype: 'm.text',
      body,
      ...(html && { format: 'org.matrix.custom.html', formatted_body: html }),
      ...(mentions && { 'm.mentions': { room: true } })
    }
  )
  return json.event_id as string
}

/** Bob rings the room (MSC4075) with no call behind: a call nobody can answer. */
export async function bobRings(roomId: string): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/org.matrix.msc4075.rtc.notification/ring${String(sequence)}`,
    await login('bob'),
    {
      notification_type: 'ring',
      sender_ts: Date.now(),
      lifetime: 90_000,
      'm.mentions': { room: true }
    }
  )
  return json.event_id as string
}

/** The types of the last events of the room, newest first: what the server holds. */
export async function bobReadsEventTypes(roomId: string): Promise<string[]> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=5`,
    bob
  )
  return ((page.chunk ?? []) as { type: string }[]).map(event => event.type)
}

/** The texts bob can read in the room, newest first. */
export async function bobReads(roomId: string): Promise<string[]> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=20`,
    bob
  )
  return ((page.chunk ?? []) as { content?: { body?: unknown } }[])
    .map(event => event.content?.body)
    .filter((body): body is string => typeof body === 'string')
}

/** Bob creates a room named `name` and invites alice to it. */
export async function bobInvitesAlice(name: string): Promise<string> {
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      invite: ['@alice:localhost']
    })
  ).room_id as string
  return roomId
}

/**
 * Ends every session of alice on the server, as an administrator removing
 * her devices would: the next request of the app gets M_UNKNOWN_TOKEN.
 */
/**
 * Reads, changes and writes the `m.direct` of a user under a lock shared by
 * every spec file: two read-then-write at once drop one of the rooms, which
 * then shows as a group.
 */
async function changeDirect(
  userId: string,
  token: string,
  change: (direct: Record<string, string[]>) => void
): Promise<void> {
  const path = `/_matrix/client/v3/user/${encodeURIComponent(userId)}/account_data/m.direct`
  const lock = join(tmpdir(), `twake-e2e-direct-${userId.slice(1, 6)}.lock`)
  for (let tries = 0; ; tries++) {
    try {
      mkdirSync(lock)
      break
    } catch {
      // A lock left by a killed run is taken over after a minute
      if (tries > 600) rmSync(lock, { recursive: true, force: true })
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  try {
    const direct = (await call('GET', path, token).catch(() => ({}))) as Record<
      string,
      string[]
    >
    change(direct)
    await call('PUT', path, token, direct)
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

/**
 * Alice counts the room as a direct one with bob, after the ones she had:
 * her first direct room with him stays the same.
 */
export async function aliceMarksDirectWithBob(roomId: string): Promise<void> {
  const alice = await login('alice')
  await changeDirect('@alice:localhost', alice, direct => {
    direct['@bob:localhost'] = [...(direct['@bob:localhost'] ?? []), roomId]
  })
}

/** The direct room of alice with a user, from her `m.direct`; null if none. */
export async function directRoomOf(
  owner: string,
  userId: string
): Promise<string | null> {
  const token = await login(owner)
  const direct = (await call(
    'GET',
    `/_matrix/client/v3/user/${encodeURIComponent(`@${owner}:localhost`)}/account_data/m.direct`,
    token
  ).catch(() => ({}))) as Record<string, string[]>
  return direct[userId]?.[0] ?? null
}

export function aliceDirectRoomWith(userId: string): Promise<string | null> {
  return directRoomOf('alice', userId)
}

/**
 * Ends the session of one device of alice on the server, as an admin would.
 * One device only: every other test of alice runs on its own device, and
 * ending them all signed out the tests running alongside.
 */
export async function endAliceSession(deviceId: string): Promise<void> {
  const admin = (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'tomadmin' },
      password: 'tomadmin-password'
    })
  ).access_token as string
  const user = encodeURIComponent('@alice:localhost')
  await call('POST', `/_synapse/admin/v2/users/${user}/delete_devices`, admin, {
    devices: [deviceId]
  })
}

/**
 * Alice ignores `userId` (a made-up one: ignoring bob would hide him from
 * the other tests), on top of whom she ignores already.
 */
export async function aliceIgnores(userId: string): Promise<void> {
  const token = await login('alice')
  const path = `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/m.ignored_user_list`
  const current = await call('GET', path, token).catch(() => ({}))
  const ignored = (current.ignored_users ?? {}) as Record<string, unknown>
  await call('PUT', path, token, {
    ignored_users: { ...ignored, [userId]: {} }
  })
}

/** Signs alice in on one more device, as another client would; its id. */
export async function newAliceDevice(name = 'E2E phone'): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'alice' },
    password: 'password',
    initial_device_display_name: name
  })
  return json.device_id as string
}

/**
 * Signs alice in on one more device that has no name and never syncs, as
 * a client that only logged in; its id.
 */
export async function newNamelessAliceDevice(): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'alice' },
    password: 'password'
  })
  return json.device_id as string
}

/**
 * A space of alice named `name` holding a channel `channelName` (both ways:
 * `m.space.child` in the space, `m.space.parent` in the channel), as the app
 * links them.
 */
export async function createSpaceWithChannel(
  name: string,
  channelName: string
): Promise<{ spaceId: string; channelId: string }> {
  const alice = await login('alice')
  const create = async (roomName: string, isSpace: boolean): Promise<string> =>
    (
      await call('POST', '/_matrix/client/v3/createRoom', alice, {
        name: roomName,
        ...(isSpace && { creation_content: { type: 'm.space' } })
      })
    ).room_id as string
  const spaceId = await create(name, true)
  const channelId = await create(channelName, false)
  const state = (roomId: string, type: string, key: string): string =>
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${type}/${encodeURIComponent(key)}`
  await call('PUT', state(spaceId, 'm.space.child', channelId), alice, {
    via: ['localhost']
  })
  await call('PUT', state(channelId, 'm.space.parent', spaceId), alice, {
    via: ['localhost'],
    canonical: true
  })
  return { spaceId, channelId }
}

/** Adds a second channel, created after the first, to the space of `createSpaceWithChannel`. */
export async function addChannelToSpace(
  spaceId: string,
  channelName: string
): Promise<string> {
  const alice = await login('alice')
  const channelId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name: channelName
    })
  ).room_id as string
  const state = (room: string, type: string, key: string): string =>
    `/_matrix/client/v3/rooms/${encodeURIComponent(room)}/state/${type}/${encodeURIComponent(key)}`
  await call('PUT', state(spaceId, 'm.space.child', channelId), alice, {
    via: ['localhost']
  })
  await call('PUT', state(channelId, 'm.space.parent', spaceId), alice, {
    via: ['localhost'],
    canonical: true
  })
  return channelId
}

/** A new space of alice, named `name`, holding her room `roomId`. */
export async function putInSpace(
  name: string,
  roomId: string
): Promise<string> {
  const alice = await login('alice')
  const spaceId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      creation_content: { type: 'm.space' }
    })
  ).room_id as string
  const state = (room: string, type: string, key: string): string =>
    `/_matrix/client/v3/rooms/${encodeURIComponent(room)}/state/${type}/${encodeURIComponent(key)}`
  await call('PUT', state(spaceId, 'm.space.child', roomId), alice, {
    via: ['localhost']
  })
  await call('PUT', state(roomId, 'm.space.parent', spaceId), alice, {
    via: ['localhost'],
    canonical: true
  })
  return spaceId
}

/**
 * Bob has read everything in the room: his receipt on its last message, as
 * a client sets it (an edit is not a message of its own).
 */
export async function bobReadsAll(roomId: string): Promise<void> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=10`,
    bob
  )
  const event = (
    page.chunk as {
      event_id: string
      type: string
      content: { 'm.relates_to'?: { rel_type?: string } }
    }[]
  ).find(
    candidate =>
      candidate.type === 'm.room.message' &&
      candidate.content['m.relates_to']?.rel_type !== 'm.replace'
  )
  if (!event) return
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(event.event_id)}`,
    bob,
    {}
  )
}

/** `registration_shared_secret` of docker/synapse/homeserver.yaml. */
const REGISTRATION_SECRET = 'e2e-registration-secret'

/**
 * A room of alice and a new user who said `text`: a test that ignores
 * someone ignores this one, never bob, whom the other tests need.
 */
export async function createRoomWithStranger(
  name: string,
  text: string,
  /** The end of the id of the new user (`-bot`: a bot by its id). */
  suffix = ''
): Promise<{ roomId: string; strangerId: string }> {
  const { strangerId, stranger } = await registerStranger('stranger', suffix)
  const alice = await login('alice')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      invite: [strangerId]
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    stranger,
    {}
  )
  await send(stranger, roomId, text)
  return { roomId, strangerId }
}

/**
 * A room of alice and a new user with a picture, given no name: the
 * conversation of two people a client made without m.direct. Answers the
 * name of the new user.
 */
export async function namelessRoomWithPicturedStranger(): Promise<string> {
  const { strangerId, stranger } = await registerStranger()
  // A 1×1 PNG
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64'
  )
  const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${stranger}`,
      'content-type': 'image/png'
    },
    body: png
  })
  const { content_uri } = (await upload.json()) as { content_uri: string }
  await call(
    'PUT',
    `/_matrix/client/v3/profile/${encodeURIComponent(strangerId)}/avatar_url`,
    stranger,
    { avatar_url: content_uri }
  )
  const alice = await login('alice')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      invite: [strangerId]
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    stranger,
    {}
  )
  await send(stranger, roomId, 'Hello')
  return strangerId.slice(1).split(':')[0] ?? ''
}

export async function registerStranger(
  prefix = 'stranger',
  /** Put after the stamp: `-bot` makes an id the app takes for a bot's. */
  suffix = ''
): Promise<{
  strangerId: string
  stranger: string
}> {
  const { createHmac } = await import('node:crypto')
  const username = `${prefix}${String(Date.now())}${suffix}`
  const registerUrl = `${HOMESERVER}/_synapse/admin/v1/register`
  const { nonce } = (await (await fetch(registerUrl)).json()) as {
    nonce: string
  }
  const mac = createHmac('sha1', REGISTRATION_SECRET)
    .update([nonce, username, 'password', 'notadmin'].join('\0'))
    .digest('hex')
  await call('POST', '/_synapse/admin/v1/register', null, {
    nonce,
    username,
    password: 'password',
    admin: false,
    mac
  })
  return {
    strangerId: `@${username}:localhost`,
    stranger: await login(username)
  }
}

/**
 * A space Bob made and Alice joined as a plain member: she may read it, not
 * add a room to it (`m.space.child` needs a moderator).
 */
export async function bobSpaceAliceJoined(name: string): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const spaceId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      preset: 'public_chat',
      creation_content: { type: 'm.space' }
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(spaceId)}`,
    alice,
    {}
  )
  return spaceId
}

/**
 * A space of Bob that Alice joined, holding three sub-spaces she was never
 * invited to: one public (`public_chat`), one open to the members of the
 * space (`restricted`, as « Add subspace » makes it, D17), one private
 * (invitation only).
 */
export async function bobSpaceWithSubspaces(
  name: string,
  publicName: string,
  restrictedName: string,
  privateName: string
): Promise<{ spaceId: string; publicId: string }> {
  const bob = await login('bob')
  const spaceId = await bobSpaceAliceJoined(name)
  const subspace = async (
    roomName: string,
    preset: string,
    joinRule?: Record<string, unknown>
  ): Promise<string> => {
    const roomId = (
      await call('POST', '/_matrix/client/v3/createRoom', bob, {
        name: roomName,
        preset,
        creation_content: { type: 'm.space' },
        ...(joinRule && {
          initial_state: [
            { type: 'm.room.join_rules', state_key: '', content: joinRule }
          ]
        })
      })
    ).room_id as string
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${encodeURIComponent(spaceId)}/state/m.space.child/${encodeURIComponent(roomId)}`,
      bob,
      { via: ['localhost'] }
    )
    return roomId
  }
  const publicId = await subspace(publicName, 'public_chat')
  await subspace(restrictedName, 'private_chat', {
    join_rule: 'restricted',
    allow: [{ type: 'm.room_membership', room_id: spaceId }]
  })
  await subspace(privateName, 'private_chat')
  return { spaceId, publicId }
}

/** A broadcast room of Alice, made before D54 (only moderators post), that Bob joined. */
export async function aliceBroadcastBobJoined(name: string): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      preset: 'public_chat',
      power_level_content_override: { events_default: 50 }
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    bob,
    {}
  )
  return roomId
}

/** A room of Bob that Alice joined. */
export async function bobRoomAliceJoined(name: string): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      preset: 'public_chat'
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    alice,
    {}
  )
  return roomId
}

/**
 * A room of Twake Space as its bridge makes it (ToM-Bridge `feat/twake-space`):
 * bob stands for the bridge at 100, alice is a member at 50, and a call needs 50.
 */
export async function spaceRoomAliceMember(name: string): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      preset: 'public_chat',
      room_alias_name: `twake-space-e2e-call-${String(Date.now())}`,
      power_level_content_override: {
        state_default: 100,
        invite: 100,
        kick: 100,
        ban: 100,
        redact: 75,
        // bob created the room: its creator, above every level (room v12)
        users: { '@alice:localhost': 50 },
        events: { 'org.matrix.msc3401.call.member': 50 }
      }
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    alice,
    {}
  )
  return roomId
}

/** Bob, who owns the room, removes Alice from it. */
export async function bobKicksAlice(roomId: string): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/kick`,
    await login('bob'),
    { user_id: '@alice:localhost' }
  )
}

/** Bob, who owns the room, bans Alice from it, with a reason. */
export async function bobBansAlice(
  roomId: string,
  reason: string
): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/ban`,
    await login('bob'),
    { user_id: '@alice:localhost', reason }
  )
}

/**
 * A room of Bob that Alice joined as a read-only member (below the level
 * that posts), with nothing said in it unless `said` is given.
 */
export async function bobRoomAliceReadOnly(
  name: string,
  said?: string
): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      preset: 'public_chat',
      power_level_content_override: {
        users: { '@alice:localhost': -1 },
        // As the app creates rooms: everyone may join a call
        events: { 'org.matrix.msc3401.call.member': 0 }
      }
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    alice,
    {}
  )
  if (said) await bobSays(roomId, said)
  return roomId
}

/** A broadcast room of Bob (only moderators post) that Alice joined. */
export async function bobBroadcastAliceJoined(name: string): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      preset: 'public_chat',
      power_level_content_override: { events_default: 50 }
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    alice,
    {}
  )
  await bobSays(roomId, 'Announcements only')
  return roomId
}

/** Alice's receipts public again: a failed test may have left them private. */
export async function aliceSendsPublicReceipts(): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/app.twake.chat.private_receipts`,
    await login('alice'),
    { enabled: false }
  )
}

/**
 * The receipts of a room as alice's own sync carries them, her private ones
 * too. Sliding sync, one room: a first `/sync` reads every room of the account,
 * seconds on a stack that has run many tests, and Synapse caches its answer.
 */
async function aliceReceipts(
  roomId: string
): Promise<
  Record<string, Record<string, Record<string, { thread_id?: string }>>>
> {
  const json = await call(
    'POST',
    '/_matrix/client/unstable/org.matrix.simplified_msc3575/sync?timeout=0',
    await login('alice'),
    {
      room_subscriptions: {
        [roomId]: { timeline_limit: 1, required_state: [] }
      },
      extensions: { receipts: { enabled: true, rooms: [roomId] } }
    }
  )
  const { receipts } = json.extensions as {
    receipts?: {
      rooms?: Record<
        string,
        {
          content?: Record<
            string,
            Record<string, Record<string, { thread_id?: string }>>
          >
        }
      >
    }
  }
  return receipts?.rooms?.[roomId]?.content ?? {}
}

/** The read receipts alice has in the room, by type, as the server keeps them. */
export async function aliceReceiptTypes(roomId: string): Promise<string[]> {
  const types = new Set<string>()
  for (const byType of Object.values(await aliceReceipts(roomId))) {
    for (const [type, users] of Object.entries(byType)) {
      if ('@alice:localhost' in users) types.add(type)
    }
  }
  return [...types]
}

/** The event alice's receipt of the main timeline is on, as the server keeps it. */
export async function aliceMainReceiptEvent(
  roomId: string
): Promise<string | null> {
  for (const [eventId, byType] of Object.entries(await aliceReceipts(roomId))) {
    for (const users of Object.values(byType)) {
      if (users['@alice:localhost']?.thread_id === 'main') return eventId
    }
  }
  return null
}

/**
 * The thread of alice's read receipt (public or private) on the event, as
 * the server keeps it: `main` for the main timeline, `null` for none.
 */
export async function aliceThreadReceipt(
  roomId: string,
  eventId: string
): Promise<string | null> {
  const byType = (await aliceReceipts(roomId))[eventId] ?? {}
  for (const users of Object.values(byType)) {
    const receipt = users['@alice:localhost']
    if (receipt?.thread_id) return receipt.thread_id
  }
  return null
}

/** Bob shares a place in the room, as Element does (`m.location`, MSC3488). */
export async function bobSharesLocation(
  roomId: string,
  body: string,
  geoUri: string
): Promise<void> {
  const bob = await login('bob')
  sequence += 1
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2eloc${String(Date.now())}${String(sequence)}`,
    bob,
    {
      msgtype: 'm.location',
      body,
      geo_uri: geoUri,
      'org.matrix.msc3488.location': { uri: geoUri, description: body }
    }
  )
}

/**
 * Alice upgrades the room to a new version (Synapse `/upgrade`): the old one
 * gets its tombstone. Returns the id of the new room.
 */
export async function aliceUpgradesRoom(roomId: string): Promise<string> {
  const alice = await login('alice')
  const json = await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/upgrade`,
    alice,
    { new_version: '10' }
  )
  return json.replacement_room as string
}

/**
 * A member writes a state event of the room, as their client would: the
 * request for an assistant and the answer to it (D132).
 */
export async function putRoomState(
  token: string,
  roomId: string,
  type: string,
  stateKey: string,
  content: Record<string, unknown>
): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${type}/${encodeURIComponent(stateKey)}`,
    token,
    content
  )
}

/** Alice sets or clears the `m.favourite` tag of a room (a pinned space). */
export async function aliceTagsFavourite(
  roomId: string,
  isFavourite: boolean
): Promise<void> {
  const alice = await login('alice')
  await call(
    isFavourite ? 'PUT' : 'DELETE',
    `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/rooms/${encodeURIComponent(roomId)}/tags/m.favourite`,
    alice,
    isFavourite ? { order: 0.5 } : undefined
  )
}

/** The content of a state event of a room, as alice reads it; null for none. */
export async function readRoomState(
  roomId: string,
  type: string,
  stateKey: string
): Promise<Record<string, unknown> | null> {
  const alice = await login('alice')
  return (await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${type}/${encodeURIComponent(stateKey)}`,
    alice
  ).catch(() => null)) as Record<string, unknown> | null
}

/**
 * The meetings associated with a room (`app.twake.chat.meeting`, one state
 * event per meeting), as bob reads them from the server: each state key and
 * content, the removed ones (empty content) left out.
 */
export async function bobReadsRoomMeetings(
  roomId: string
): Promise<{ stateKey: string; content: Record<string, unknown> }[]> {
  const bob = await login('bob')
  const events = (await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state`,
    bob
  )) as unknown as {
    type: string
    state_key: string
    content: Record<string, unknown>
  }[]
  return events
    .filter(
      event =>
        event.type === 'app.twake.chat.meeting' &&
        Object.keys(event.content).length > 0
    )
    .map(event => ({ stateKey: event.state_key, content: event.content }))
}

/** The membership of a user in a room, as alice reads it; null for none. */
export async function membershipOf(
  roomId: string,
  userId: string
): Promise<string | null> {
  const alice = await login('alice')
  const json = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.member/${encodeURIComponent(userId)}`,
    alice
  ).catch(() => null)
  return typeof json?.membership === 'string' ? json.membership : null
}

/** A user joins a room they were invited to. */
export async function joinAs(token: string, roomId: string): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    token,
    {}
  )
}

/** A member invites a user, as the client of the owner of an assistant does. */
export async function inviteAs(
  token: string,
  roomId: string,
  userId: string
): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/invite`,
    token,
    { user_id: userId }
  )
}

/** A user leaves a room, as an assistant does once deleted (/delete). */
export async function leaveAs(token: string, roomId: string): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/leave`,
    token,
    {}
  )
}

/**
 * A direct room of alice with a new user, in her m.direct, who joined it:
 * the room of an assistant a test answers for in place of ToM. Gives the
 * new user and their token, to leave it.
 */
export async function aliceDirectRoomWithStranger(): Promise<{
  roomId: string
  strangerId: string
  stranger: string
}> {
  const { strangerId, stranger } = await registerStranger()
  const alice = await login('alice')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      is_direct: true,
      invite: [strangerId],
      preset: 'trusted_private_chat'
    })
  ).room_id as string
  await joinAs(stranger, roomId)
  await changeDirect('@alice:localhost', alice, direct => {
    direct[strangerId] = [roomId]
  })
  return { roomId, strangerId, stranger }
}

/** A new user invites alice to a direct room and writes in it (D186). */
export async function strangerDirectInvitesAlice(
  text: string
): Promise<{ username: string }> {
  const { strangerId, stranger } = await registerStranger('dmfrom')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', stranger, {
      is_direct: true,
      invite: ['@alice:localhost'],
      preset: 'trusted_private_chat'
    })
  ).room_id as string
  await send(stranger, roomId, text)
  return { username: strangerId.slice(1).split(':')[0] ?? '' }
}

/** Bob counts the room as a direct one with alice, after the ones he had. */
export async function bobMarksDirectWithAlice(roomId: string): Promise<void> {
  const bob = await login('bob')
  await changeDirect('@bob:localhost', bob, direct => {
    direct['@alice:localhost'] = [...(direct['@alice:localhost'] ?? []), roomId]
  })
}

/**
 * An encrypted direct conversation of alice and bob as Twake Chat opens
 * one (trusted_private_chat: both at level 100), in the m.direct of both,
 * where bob said `text`.
 */
export async function createDirectRoom(text: string): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      is_direct: true,
      invite: ['@bob:localhost'],
      preset: 'trusted_private_chat',
      initial_state: [
        {
          type: 'm.room.encryption',
          state_key: '',
          content: { algorithm: 'm.megolm.v1.aes-sha2' }
        }
      ]
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    bob,
    {}
  )
  await send(bob, roomId, text)
  await aliceMarksDirectWithBob(roomId)
  await bobMarksDirectWithAlice(roomId)
  return roomId
}

/**
 * An encrypted channel of alice with bob and another user, opened by a
 * client that gives its members no right to write state: alice's request
 * for her assistant opens the answer to them (D142).
 */
export async function createEncryptedChannel(
  name: string,
  other: { userId: string; token: string }
): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      preset: 'private_chat',
      invite: ['@bob:localhost', other.userId],
      initial_state: [
        {
          type: 'm.room.encryption',
          state_key: '',
          content: { algorithm: 'm.megolm.v1.aes-sha2' }
        }
      ]
    })
  ).room_id as string
  for (const token of [bob, other.token]) {
    await call(
      'POST',
      `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
      token,
      {}
    )
  }
  return roomId
}

/** Files a room of alice in low priority, as another client would (the app's own menu has no such entry, D231). */
export async function aliceFilesLowPriority(roomId: string): Promise<void> {
  const token = await login('alice')
  const base = `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/rooms/${encodeURIComponent(roomId)}/tags`
  await call('DELETE', `${base}/m.favourite`, token).catch(() => ({}))
  await call('PUT', `${base}/m.lowpriority`, token, { order: 0.5 })
}

/**
 * Alice's built-in folders back as they were (D354): their entries out of
 * `app.twake.chat.folders`, her own folders kept. A test that hides one
 * would leave the other tests without its chip.
 */
export async function resetAliceBuiltinFolders(): Promise<void> {
  const token = await login('alice')
  const path = `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/app.twake.chat.folders`
  const current = await call('GET', path, token).catch(() => ({}))
  const folders = Array.isArray(current.folders) ? current.folders : []
  await call('PUT', path, token, {
    folders: folders.filter(
      (folder: unknown) =>
        typeof folder !== 'object' || folder === null || !('builtin' in folder)
    )
  })
}

/**
 * A second account for alice to add (D373), with a room of its own and a
 * friend in it who writes there: the friend's token answers `friendSays`.
 */
export async function secondAccountWithRoom(name: string): Promise<{
  username: string
  userId: string
  roomId: string
  friendSays: (text: string) => Promise<string>
}> {
  const { strangerId: userId, stranger: token } =
    await registerStranger('second')
  const { strangerId: friendId, stranger: friend } =
    await registerStranger('friend')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', token, {
      name,
      invite: [friendId]
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    friend,
    {}
  )
  await send(token, roomId, 'Hello from the second account')
  return {
    username: userId.slice(1).split(':')[0] ?? '',
    userId,
    roomId,
    friendSays: text => send(friend, roomId, text)
  }
}

/** Bob corrects his message, as Matrix clients do (`m.replace`). */
export async function bobEdits(
  roomId: string,
  eventId: string,
  text: string
): Promise<string> {
  return bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `* ${text}`,
    'm.new_content': { msgtype: 'm.text', body: text },
    'm.relates_to': { rel_type: 'm.replace', event_id: eventId }
  })
}

/**
 * How many room keys of the room the key backup of alice holds: what a new
 * device of hers downloads to read the history.
 */
export async function aliceBackedUpSessions(roomId: string): Promise<number> {
  return (await aliceBackedUpSessionIds(roomId)).length
}

/**
 * The ids of the room keys of the room in the key backup of alice: the
 * `session_id` of an encrypted message says which one it needs.
 */
export async function aliceBackedUpSessionIds(
  roomId: string
): Promise<string[]> {
  const alice = await login('alice')
  const version = await call(
    'GET',
    '/_matrix/client/v3/room_keys/version',
    alice
  ).catch(() => null)
  if (!version) return []
  const keys = (await call(
    'GET',
    `/_matrix/client/v3/room_keys/keys/${encodeURIComponent(roomId)}?version=${String(version.version)}`,
    alice
  )) as { sessions?: Record<string, unknown> }
  return Object.keys(keys.sessions ?? {})
}

/** Bob's device has published its keys: the others can share theirs with it. */
export async function bobDeviceHasKeys(deviceId: string): Promise<boolean> {
  const alice = await login('alice')
  const { device_keys: keys } = (await call(
    'POST',
    '/_matrix/client/v3/keys/query',
    alice,
    { device_keys: { '@bob:localhost': [] } }
  )) as { device_keys: Record<string, Record<string, unknown>> }
  return keys['@bob:localhost']?.[deviceId] !== undefined
}

/** Bob in Alice's address book at ToM (the stack lists no organisation). */
export async function bobInAliceAddressBook(): Promise<void> {
  const token = await login('alice')
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json'
  }
  // A name given to Bob by an earlier test (POST keeps what exists): back to
  // « bob », or the next calls test sees « Robert » ring
  const book = (await (
    await fetch('http://127.0.0.1:3001/_twake/addressbook', { headers })
  ).json()) as {
    contacts?: { id: string; mxid: string; display_name: string }[]
  }
  for (const entry of book.contacts ?? []) {
    if (entry.mxid === '@bob:localhost' && entry.display_name !== 'bob') {
      await fetch(`http://127.0.0.1:3001/_twake/addressbook/${entry.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ mxid: entry.mxid, display_name: 'bob' })
      })
    }
  }
  await fetch('http://127.0.0.1:3001/_twake/addressbook', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      // Alice too, as an organisation lists its own member: never shown
      contacts: [
        { mxid: '@bob:localhost', display_name: 'bob' },
        { mxid: '@alice:localhost', display_name: 'alice' }
      ]
    })
  })
}

/**
 * A room of alice and bob with no name and no `m.direct`, as some clients
 * make a direct conversation: it is named after bob, called `peerName` there.
 */
export async function createUnnamedRoomWithBob(
  peerName: string
): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      invite: ['@bob:localhost']
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    bob,
    {}
  )
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.member/${encodeURIComponent('@bob:localhost')}`,
    bob,
    { membership: 'join', displayname: peerName }
  )
  await send(bob, roomId, 'hello')
  return roomId
}

const MASTER_RULE =
  '/_matrix/client/v3/pushrules/global/override/.m.rule.master/enabled'

/**
 * « Do not disturb » of a user is the master push rule of the account
 * (Clément, 2026-11-10, D652): set as another client of theirs (Element, a
 * phone) would. It outlives the browser and silences every session of the
 * account: only erin's is switched, a test that changes it sets it back.
 */
export async function setsDoNotDisturb(
  user: string,
  isOn: boolean
): Promise<void> {
  await call('PUT', MASTER_RULE, await login(user), { enabled: isOn })
}

/** What the server holds: the master push rule of the user is enabled. */
export async function hasDoNotDisturb(user: string): Promise<boolean> {
  const json = await call('GET', MASTER_RULE, await login(user))
  return json.enabled === true
}

/**
 * A new user and alice as another client leaves them (Clément, 2026-11-20,
 * D758, D760): two unnamed rooms of two made without `is_direct`, each with
 * its history (the older one written first, so that the newer one holds
 * the latest message), then an empty direct room in the `m.direct` of
 * alice, and a named room of the two from which alice opens the profile
 * (a named room is a group, never the conversation). A new user each run:
 * an unnamed room with bob would change whom « Message » opens for the
 * other tests.
 */
export async function oldGroupsOfTwoWithStranger(stamp: string): Promise<{
  strangerId: string
  strangerName: string
  teamId: string
  olderGroupId: string
  newerGroupId: string
  emptyDirectId: string
}> {
  // No hyphen in the id: Chromium breaks a long name there
  const { strangerId, stranger } = await registerStranger('oldpair')
  const alice = await login('alice')
  const roomWithStranger = async (
    content: Record<string, unknown>
  ): Promise<string> => {
    const roomId = (
      await call('POST', '/_matrix/client/v3/createRoom', alice, {
        invite: [strangerId],
        ...content
      })
    ).room_id as string
    await joinAs(stranger, roomId)
    return roomId
  }
  const teamId = await roomWithStranger({ name: `Team ${stamp}` })
  const olderGroupId = await roomWithStranger({})
  await send(stranger, olderGroupId, `Older words ${stamp}`)
  await send(alice, olderGroupId, `Older answer ${stamp}`)
  const newerGroupId = await roomWithStranger({})
  await send(stranger, newerGroupId, `Newer words ${stamp}`)
  await send(alice, newerGroupId, `Newer answer ${stamp}`)
  const emptyDirectId = await roomWithStranger({
    is_direct: true,
    preset: 'trusted_private_chat'
  })
  await changeDirect('@alice:localhost', alice, direct => {
    direct[strangerId] = [emptyDirectId]
  })
  return {
    strangerId,
    strangerName: strangerId.slice(1).split(':')[0] ?? '',
    teamId,
    olderGroupId,
    newerGroupId,
    emptyDirectId
  }
}

const SCHEDULE_TYPE = 'app.twake.chat.notification_schedule'
const scheduleOf = (user: string): string =>
  `/_matrix/client/v3/user/${encodeURIComponent(`@${user}:localhost`)}/account_data/${SCHEDULE_TYPE}`

/**
 * The notification schedule of a user (Clément, 2026-11-20): account data,
 * set as another device of theirs would. It silences every tab of the
 * account outside its hours: only erin's is set, in the serial group of
 * `do-not-disturb.e2e.ts`, and `{}` (no schedule) puts it back.
 */
export async function setsNotificationSchedule(
  user: string,
  content: Record<string, unknown>
): Promise<void> {
  await call('PUT', scheduleOf(user), await login(user), content)
}

/** What the server holds as the notification schedule of the user; `{}` when none. */
export async function notificationScheduleOf(
  user: string
): Promise<Record<string, unknown>> {
  // Never set: M_NOT_FOUND
  return call('GET', scheduleOf(user), await login(user)).catch(() => ({}))
}

/** The newest reply of the thread `threadId`, as bob reads it. */
export async function bobReadsLastOfThread(
  roomId: string,
  threadId: string
): Promise<{ eventId: string; content: Record<string, unknown> }> {
  const page = await call(
    'GET',
    `/_matrix/client/v1/rooms/${encodeURIComponent(roomId)}/relations/${encodeURIComponent(threadId)}/m.thread?dir=b&limit=1`,
    await login('bob')
  )
  const [event] = page.chunk as {
    event_id: string
    content: Record<string, unknown>
  }[]
  if (!event) throw new Error(`No reply in the thread ${threadId}`)
  return { eventId: event.event_id, content: event.content }
}

/** Bob reads the thread `threadId` up to its newest reply (a thread receipt). */
export async function bobReadsThread(
  roomId: string,
  threadId: string
): Promise<void> {
  const { eventId } = await bobReadsLastOfThread(roomId, threadId)
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(eventId)}`,
    await login('bob'),
    { thread_id: threadId }
  )
}
