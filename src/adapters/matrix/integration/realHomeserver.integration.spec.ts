// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient, Direction, type MatrixClient } from 'matrix-js-sdk'

import { type MatrixChatRepository } from '@/adapters/matrix/MatrixChatRepository'
import {
  deviceIdStorageKey,
  loginWithToken
} from '@/adapters/matrix/matrixLogin'
import {
  startMatrixChat,
  type MatrixChat
} from '@/adapters/matrix/startMatrixChat'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { makeFetchChatView } from '@/application/useCases/fetchChatView'
import { makeFetchSpaceRoomSummaries } from '@/application/useCases/fetchSpaceRoomSummaries'
import { makeMarkRoomAsRead } from '@/application/useCases/markRoomAsRead'
import { makeSendMessage } from '@/application/useCases/sendMessage'

import { signInThroughSso } from './ssoSignIn'

const HOMESERVER = 'http://127.0.0.1:8008'
const POLL_INTERVAL_MS = 250
const POLL_TIMEOUT_MS = 20_000

const makeStorage = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const items = new Map<string, string>()
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    }
  }
}

async function waitFor<T>(read: () => Promise<T | null | false>): Promise<T> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  for (;;) {
    const value = await read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Timed out waiting for the sync')
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
  }
}

describe('a real Synapse', () => {
  const storage = makeStorage()
  let alice: MatrixClient
  let bob: MatrixClient
  let bobChat: MatrixChat
  let app: ChatApp
  const analytics = new InMemoryAnalytics()
  let repository: MatrixChatRepository
  let spaceId: string
  let roomId: string
  let rootId: string

  beforeAll(async () => {
    // Alice signs in through the SSO, as a user of Twake does
    const loginToken = await signInThroughSso(
      HOMESERVER,
      'alice@twake.test',
      'password'
    )
    const credentials = await loginWithToken(HOMESERVER, loginToken, storage)
    alice = createClient({
      baseUrl: HOMESERVER,
      userId: credentials.userId,
      deviceId: credentials.deviceId,
      accessToken: credentials.accessToken
    })

    // Bob is the user whose chat the repository reads
    const bobLogin = await createClient({ baseUrl: HOMESERVER }).loginRequest({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'bob' },
      password: 'password'
    })
    bob = createClient({
      baseUrl: HOMESERVER,
      userId: bobLogin.user_id,
      deviceId: bobLogin.device_id,
      accessToken: bobLogin.access_token
    })

    // A space that is also a channel, with a channel inside it
    spaceId = (
      await alice.createRoom({
        name: 'Integration space',
        creation_content: { type: 'm.space' },
        invite: [bob.getUserId() ?? '']
      })
    ).room_id
    roomId = (
      await alice.createRoom({
        name: 'Integration channel',
        invite: [bob.getUserId() ?? '']
      })
    ).room_id
    await alice.sendStateEvent(
      spaceId,
      'm.space.child' as never,
      { via: ['localhost'] } as never,
      roomId
    )
    await bob.joinRoom(spaceId)
    await bob.joinRoom(roomId)

    // Bob starts a thread, Alice replies twice, then writes in the channel
    rootId = (await bob.sendTextMessage(roomId, 'azdazdzad')).event_id
    await alice.sendMessage(roomId, rootId, {
      msgtype: 'm.text',
      body: 'first reply'
    } as never)
    await alice.sendMessage(roomId, rootId, {
      msgtype: 'm.text',
      body: 'zadazdzadaz'
    } as never)
    await alice.sendTextMessage(roomId, 'a message of the channel')

    bobChat = await startMatrixChat(
      {
        homeserverUrl: HOMESERVER,
        userId: bobLogin.user_id,
        deviceId: bobLogin.device_id,
        accessToken: bobLogin.access_token
      },
      { useIndexedDB: false }
    )
    repository = bobChat.repository
    app = createChatApp({
      chatRepository: repository,
      roomManagement: bobChat.roomManagement,
      encryption: bobChat.encryption,
      analytics
    })
  }, 90_000)

  afterAll(() => {
    bobChat.stop()
  })

  it('signs in through the SSO and keeps the device after a reload', async () => {
    const loginToken = await signInThroughSso(
      HOMESERVER,
      'alice@twake.test',
      'password'
    )

    const again = await loginWithToken(HOMESERVER, loginToken, storage)

    expect(again.userId).toBe('@alice:localhost')
    expect(again.deviceId).toBe(storage.getItem(deviceIdStorageKey(HOMESERVER)))
    expect(again.deviceId).toBe(alice.getDeviceId())
  })

  it('lists the space and the channel inside it', async () => {
    const rooms = await waitFor(async () => {
      const found = await repository.fetchSpaceRooms(spaceId)
      return found.length > 0 && found
    })

    expect(rooms.map(room => [room.name, room.kind, room.isSpace])).toEqual([
      ['Integration channel', 'discussion', false]
    ])
    expect(rooms[0]?.parentSpaceIds).toEqual([spaceId])
  })

  it('shows the messages of the channel with the card of the thread', async () => {
    const fetchChatView = makeFetchChatView({ chatRepository: repository })

    const view = await waitFor(async () => {
      const current = await fetchChatView(roomId)
      // The count comes from the server before the replies are loaded
      return current?.messages.some(
        m => m.thread?.replyCount === 2 && m.thread.lastReply !== null
      )
        ? current
        : false
    })

    expect(view.info.name).toBe('Integration channel')
    expect(view.messages.map(message => [message.text, message.isOwn])).toEqual(
      [
        ['azdazdzad', true],
        ['a message of the channel', false]
      ]
    )
    expect(view.messages[0]?.thread).toMatchObject({
      title: 'azdazdzad',
      replyCount: 2,
      lastReply: { text: 'zadazdzadaz', senderId: '@alice:localhost' }
    })
  })

  it('makes the room unread for a reply in a thread, then reads it all', async () => {
    const analytics = new InMemoryAnalytics()
    const fetchSummaries = makeFetchSpaceRoomSummaries({
      chatRepository: repository
    })
    const markRoomAsRead = makeMarkRoomAsRead({
      chatRepository: repository,
      analytics
    })

    const before = await waitFor(async () => {
      const summaries = await fetchSummaries(spaceId)
      return summaries.rooms[0]?.unread.unreadCount ? summaries : false
    })
    const result = await markRoomAsRead(roomId, 'pointer')
    const after = await waitFor(async () => {
      const summaries = await fetchSummaries(spaceId)
      return summaries.rooms[0]?.unread.unreadCount === 0 && summaries
    })

    // Two thread replies, followed because Bob started the thread, and one
    // message of the channel
    expect(before.unread.unreadCount).toBe(3)
    expect(result).toEqual({ ok: true })
    expect(after.unread).toEqual({ unreadCount: 0, mentionCount: 0 })
  })

  it('sends a message that the other user receives', async () => {
    const sendMessage = makeSendMessage({
      chatRepository: repository,
      analytics: new InMemoryAnalytics()
    })

    const result = await sendMessage(roomId, '  from Bob  ', {
      input: 'keyboard'
    })
    // Alice reads the history from the server, not from a sync
    const history = await alice.createMessagesRequest(
      roomId,
      null,
      10,
      Direction.Backward
    )
    const bodies = history.chunk.map((event): unknown => event.content.body)

    expect(result).toEqual({ ok: true })
    expect(bodies).toContain('from Bob')
  })

  it('tells a subscriber when another user writes', async () => {
    const listener = jest.fn()
    const unsubscribe = app.subscribe(listener)

    await alice.sendTextMessage(roomId, 'live message')
    const view = await waitFor(async () => {
      const current = await app.fetchChatView(roomId)
      return current?.messages.some(m => m.text === 'live message')
        ? current
        : false
    })
    unsubscribe()

    expect(listener).toHaveBeenCalled()
    expect(view.messages.at(-1)?.text).toBe('live message')
  })

  it('loads the history page by page, in order, until there is no more', async () => {
    const manyId = (
      await alice.createRoom({
        name: 'Many messages',
        invite: [bob.getUserId() ?? '']
      })
    ).room_id
    for (let index = 0; index < 60; index += 1) {
      await alice.sendTextMessage(manyId, `m${String(index)}`)
    }
    // Bob arrives after: sliding sync gives him the last messages only
    await bob.joinRoom(manyId)

    const first = await waitFor(async () => {
      const view = await app.fetchChatView(manyId)
      return view?.messages.length ? view : false
    })
    for (let page = 0; page < 10; page += 1) {
      const view = await app.fetchChatView(manyId)
      if (!view?.hasOlderMessages) break
      await app.loadOlderMessages(manyId, 'pointer')
    }
    const all = await app.fetchChatView(manyId)

    expect(first.messages.length).toBeLessThan(60)
    expect(first.hasOlderMessages).toBe(true)
    expect(all?.messages.map(message => message.text)).toEqual(
      Array.from({ length: 60 }, (_, index) => `m${String(index)}`)
    )
    expect(all?.hasOlderMessages).toBe(false)
  }, 90_000)

  it('searches what this device read of a long history, and mutes a room', async () => {
    const searchRoomId = (
      await alice.createRoom({
        name: 'Search',
        invite: [bob.getUserId() ?? '']
      })
    ).room_id
    for (let index = 0; index < 50; index += 1) {
      await alice.sendTextMessage(
        searchRoomId,
        index === 7 ? 'La RÉUNION du lundi' : `filler ${String(index)}`
      )
    }
    await bob.joinRoom(searchRoomId)
    await waitFor(async () => {
      const view = await app.fetchChatView(searchRoomId)
      return view?.messages.length ? view : false
    })

    // The index holds what this device has read: read the history back
    while ((await app.fetchChatView(searchRoomId))?.hasOlderMessages) {
      await app.loadOlderMessages(searchRoomId, 'pointer')
    }
    const found = await app.searchMessages(
      searchRoomId,
      { query: 'reunion lundi', senderId: null, since: null, hasFile: false },
      'keyboard'
    )
    const levelOf = async (): Promise<string | undefined> =>
      (await app.fetchChatView(searchRoomId))?.info.notificationLevel
    const silenced = await app.setNotificationLevel(
      searchRoomId,
      'none',
      'pointer'
    )
    await waitFor(async () => ((await levelOf()) === 'none' ? true : false))
    const muted = await app.setNotificationLevel(
      searchRoomId,
      'mentions',
      'pointer'
    )
    await waitFor(async () => ((await levelOf()) === 'mentions' ? true : false))
    const unmuted = await app.setNotificationLevel(
      searchRoomId,
      'all',
      'pointer'
    )
    await waitFor(async () => ((await levelOf()) === 'all' ? true : false))

    expect(found).toMatchObject({ ok: true, isComplete: true })
    expect(found.ok && found.messages.map(message => message.text)).toEqual([
      'La RÉUNION du lundi'
    ])
    expect(silenced).toEqual({ ok: true })
    expect(muted).toEqual({ ok: true })
    expect(unmuted).toEqual({ ok: true })
  }, 90_000)
})
