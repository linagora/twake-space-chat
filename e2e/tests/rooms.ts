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

export async function endAllSessions(user: string): Promise<void> {
  await call('POST', '/_matrix/client/v3/logout/all', await login(user), {})
}

export async function login(user: string): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: 'password',
    device_id: 'E2E_API'
  })
  return json.access_token as string
}

export async function downloadMedia(
  user: string,
  mxc: string
): Promise<Uint8Array> {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v1/media/download/${mxc.replace('mxc://', '')}`,
    { headers: { authorization: `Bearer ${await login(user)}` } }
  )
  if (!response.ok)
    throw new Error(`download ${mxc}: ${String(response.status)}`)
  return new Uint8Array(await response.arrayBuffer())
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

export async function createRoom(
  name: string,
  rootText: string,
  replies: readonly string[] = [],
  options: {
    encrypted?: boolean
    alias?: string
    roomVersion?: string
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
      power_level_content_override: {
        events: {
          'org.matrix.msc3401.call.member': 0,
          'org.matrix.msc4332.commands': 0,
          'm.bot.commands': 0,
          'app.twake.chat.thread_resolved': 0
        }
      },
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

export async function createEmptyRoom(name: string): Promise<string> {
  const alice = await login('alice')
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

export async function publicRoomNames(term: string): Promise<string[]> {
  const bob = await login('bob')
  const { chunk } = (await call('POST', '/_matrix/client/v3/publicRooms', bob, {
    filter: { generic_search_term: term }
  })) as { chunk: { name?: string }[] }
  return chunk.map(room => room.name ?? '')
}

export async function aliceEncryptsRoom(roomId: string): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.encryption`,
    await login('alice'),
    { algorithm: 'm.megolm.v1.aes-sha2' }
  )
}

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

export async function aliceHearsMentionsOnly(roomId: string): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/pushrules/global/room/${encodeURIComponent(roomId)}`,
    await login('alice'),
    { actions: [] }
  )
}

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

export async function aliceInvitesBob(roomId: string): Promise<void> {
  const alice = await login('alice')
  const bob = await login('bob')
  const id = encodeURIComponent(roomId)
  await call('POST', `/_matrix/client/v3/rooms/${id}/invite`, alice, {
    user_id: '@bob:localhost'
  })
  await call('POST', `/_matrix/client/v3/join/${id}`, bob, {})
}

export async function bobReadsRoomType(roomId: string): Promise<string | null> {
  const bob = await login('bob')
  const create = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.create`,
    bob
  )
  return typeof create.type === 'string' ? create.type : null
}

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

export async function bobAsks(
  roomId: string,
  text: string,
  expiresTs = Date.now() + 60 * 60 * 1000,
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

export async function aliceReadsVisibility(): Promise<string> {
  const response = await fetch(
    `http://127.0.0.1:3001/_twake/v1/user_info/${encodeURIComponent('@alice:localhost')}/visibility`,
    { headers: { authorization: `Bearer ${await login('alice')}` } }
  )
  const body = (await response.json()) as { visibility?: string }
  return body.visibility ?? ''
}

export async function bobSetsStatus(text: string): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/presence/${encodeURIComponent('@bob:localhost')}/status`,
    await login('bob'),
    { presence: 'online', status_msg: text }
  )
}

export async function bobReadsStatusOf(userId: string): Promise<string> {
  const json = await call(
    'GET',
    `/_matrix/client/v3/presence/${encodeURIComponent(userId)}/status`,
    await login('bob')
  )
  return typeof json.status_msg === 'string' ? json.status_msg : ''
}

export async function bobSays(
  roomId: string,
  text: string,
  threadId?: string
): Promise<string> {
  return send(await login('bob'), roomId, text, threadId)
}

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

export async function aliceSays(
  roomId: string,
  text: string,
  threadId?: string
): Promise<string> {
  return send(await login('alice'), roomId, text, threadId)
}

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

export async function bobSaysUndecryptable(roomId: string): Promise<string> {
  return bobSends(roomId, 'm.room.encrypted', {
    algorithm: 'm.megolm.v1.aes-sha2',
    ciphertext: 'AwgAEnA',
    device_id: 'NOSUCHDEVICE',
    sender_key: 'nosuchsenderkey',
    session_id: 'nosuchsession'
  })
}

export async function bobReacts(
  roomId: string,
  eventId: string,
  key: string
): Promise<void> {
  await bobSends(roomId, 'm.reaction', {
    'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key }
  })
}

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

export async function bobReadsEventTypes(roomId: string): Promise<string[]> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=5`,
    bob
  )
  return ((page.chunk ?? []) as { type: string }[]).map(event => event.type)
}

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

export async function aliceMarksDirectWithBob(roomId: string): Promise<void> {
  const alice = await login('alice')
  await changeDirect('@alice:localhost', alice, direct => {
    direct['@bob:localhost'] = [...(direct['@bob:localhost'] ?? []), roomId]
  })
}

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

export async function aliceIgnores(userId: string): Promise<void> {
  const token = await login('alice')
  const path = `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/m.ignored_user_list`
  const current = await call('GET', path, token).catch(() => ({}))
  const ignored = (current.ignored_users ?? {}) as Record<string, unknown>
  await call('PUT', path, token, {
    ignored_users: { ...ignored, [userId]: {} }
  })
}

export async function newAliceDevice(name = 'E2E phone'): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'alice' },
    password: 'password',
    initial_device_display_name: name
  })
  return json.device_id as string
}

export async function newNamelessAliceDevice(): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'alice' },
    password: 'password'
  })
  return json.device_id as string
}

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

const REGISTRATION_SECRET = 'e2e-registration-secret'

export async function createRoomWithStranger(
  name: string,
  text: string,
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

export async function namelessRoomWithPicturedStranger(): Promise<string> {
  const { strangerId, stranger } = await registerStranger()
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

export async function bobKicksAlice(roomId: string): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/kick`,
    await login('bob'),
    { user_id: '@alice:localhost' }
  )
}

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

export async function aliceSendsPublicReceipts(): Promise<void> {
  await call(
    'PUT',
    `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/app.twake.chat.private_receipts`,
    await login('alice'),
    { enabled: false }
  )
}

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

export async function aliceReceiptTypes(roomId: string): Promise<string[]> {
  const types = new Set<string>()
  for (const byType of Object.values(await aliceReceipts(roomId))) {
    for (const [type, users] of Object.entries(byType)) {
      if ('@alice:localhost' in users) types.add(type)
    }
  }
  return [...types]
}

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

export async function joinAs(token: string, roomId: string): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    token,
    {}
  )
}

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

export async function leaveAs(token: string, roomId: string): Promise<void> {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/leave`,
    token,
    {}
  )
}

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

export async function bobMarksDirectWithAlice(roomId: string): Promise<void> {
  const bob = await login('bob')
  await changeDirect('@bob:localhost', bob, direct => {
    direct['@alice:localhost'] = [...(direct['@alice:localhost'] ?? []), roomId]
  })
}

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

export async function aliceFilesLowPriority(roomId: string): Promise<void> {
  const token = await login('alice')
  const base = `/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/rooms/${encodeURIComponent(roomId)}/tags`
  await call('DELETE', `${base}/m.favourite`, token).catch(() => ({}))
  await call('PUT', `${base}/m.lowpriority`, token, { order: 0.5 })
}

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

export async function aliceBackedUpSessions(roomId: string): Promise<number> {
  return (await aliceBackedUpSessionIds(roomId)).length
}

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

export async function bobInAliceAddressBook(): Promise<void> {
  const token = await login('alice')
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json'
  }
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
      contacts: [
        { mxid: '@bob:localhost', display_name: 'bob' },
        { mxid: '@alice:localhost', display_name: 'alice' }
      ]
    })
  })
}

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

export async function setsDoNotDisturb(
  user: string,
  isOn: boolean
): Promise<void> {
  await call('PUT', MASTER_RULE, await login(user), { enabled: isOn })
}

export async function hasDoNotDisturb(user: string): Promise<boolean> {
  const json = await call('GET', MASTER_RULE, await login(user))
  return json.enabled === true
}

export async function oldGroupsOfTwoWithStranger(stamp: string): Promise<{
  strangerId: string
  strangerName: string
  teamId: string
  olderGroupId: string
  newerGroupId: string
  emptyDirectId: string
}> {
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

export async function setsNotificationSchedule(
  user: string,
  content: Record<string, unknown>
): Promise<void> {
  await call('PUT', scheduleOf(user), await login(user), content)
}

export async function notificationScheduleOf(
  user: string
): Promise<Record<string, unknown>> {
  return call('GET', scheduleOf(user), await login(user)).catch(() => ({}))
}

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
