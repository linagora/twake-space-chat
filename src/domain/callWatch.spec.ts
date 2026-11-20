import '../../public/call-watch.js'

import {
  forgetPersistentSession,
  storePersistentSession,
  type SessionVault
} from '@/adapters/matrix/persistentSession'

interface Session {
  homeserverUrl: string
  accessToken: string
}
const { readSealedSession, ringIsOver, sendDecline, fetchRingIsOver } =
  globalThis as typeof globalThis & {
    readSealedSession: (
      get: (key: string) => Promise<unknown>,
      userId: string
    ) => Promise<Session | null>
    ringIsOver: (
      events: Record<string, unknown>[],
      userId: string,
      ringEventId: string,
      now?: number
    ) => boolean
    sendDecline: (
      session: Session,
      roomId: string,
      ringEventId: string,
      send?: (url: string, init?: RequestInit) => Promise<Response>
    ) => Promise<boolean>
    fetchRingIsOver: (
      session: Session,
      roomId: string,
      userId: string,
      ringEventId: string,
      send?: (url: string, init?: RequestInit) => Promise<Response>
    ) => Promise<boolean>
  }

const BOB = '@bob:test'
const ALICE = '@alice:test'
const RING = '$ring'
const CALL_MEMBER = 'org.matrix.msc3401.call.member'
const FOUR_HOURS = 4 * 60 * 60 * 1000

const member = (
  sender: string,
  content: Record<string, unknown> = { device_id: 'D' }
): Record<string, unknown> => ({
  type: CALL_MEMBER,
  sender,
  state_key: `_${sender}_D_m.call`,
  origin_server_ts: Date.now(),
  content
})
const left = (sender: string): Record<string, unknown> => member(sender, {})
const decline = (
  sender: string,
  ring = RING,
  type = 'org.matrix.msc4310.rtc.decline'
): Record<string, unknown> => ({
  type,
  sender,
  content: { 'm.relates_to': { rel_type: 'm.reference', event_id: ring } }
})

function mapVault(): SessionVault {
  const store = new Map<string, unknown>()
  return {
    get: key => Promise.resolve(store.get(key)),
    set: (key, value) => {
      store.set(key, value)
      return Promise.resolve()
    },
    delete: key => {
      store.delete(key)
      return Promise.resolve()
    }
  }
}

const CREDENTIALS = {
  homeserverUrl: 'https://hs.test',
  userId: BOB,
  deviceId: 'DEV',
  accessToken: 'secret'
}

describe('the session the worker reads', () => {
  it('opens what the page sealed', async () => {
    const vault = mapVault()
    await storePersistentSession(vault, CREDENTIALS)

    await expect(readSealedSession(vault.get, BOB)).resolves.toMatchObject({
      homeserverUrl: 'https://hs.test',
      accessToken: 'secret'
    })
  })

  it('finds nothing once signed out, or for another account', async () => {
    const vault = mapVault()
    await storePersistentSession(vault, CREDENTIALS)

    await expect(readSealedSession(vault.get, ALICE)).resolves.toBeNull()
    await forgetPersistentSession(vault, BOB)
    await expect(readSealedSession(vault.get, BOB)).resolves.toBeNull()
  })

  it('refuses a session of another account, or with no token', async () => {
    const vault = mapVault()
    await storePersistentSession(vault, CREDENTIALS)
    const stored = await vault.get(`session:${BOB}`)
    await vault.set(`session:${ALICE}`, stored)

    await expect(readSealedSession(vault.get, ALICE)).resolves.toBeNull()

    const key = (await vault.get('key')) as CryptoKey
    const seal = async (value: unknown): Promise<unknown> => {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        new TextEncoder().encode(JSON.stringify(value))
      )
      return { iv, data }
    }
    await vault.set(
      `session:${BOB}`,
      await seal({ userId: BOB, homeserverUrl: 'https://hs.test' })
    )
    await expect(readSealedSession(vault.get, BOB)).resolves.toBeNull()
    await vault.set(
      `session:${BOB}`,
      await seal({ userId: BOB, accessToken: 'secret' })
    )
    await expect(readSealedSession(vault.get, BOB)).resolves.toBeNull()
  })

  it('finds nothing in an empty vault', async () => {
    await expect(readSealedSession(mapVault().get, BOB)).resolves.toBeNull()
  })
})

describe('ringIsOver', () => {
  it('goes on while the caller is in the call', () => {
    expect(ringIsOver([member(ALICE)], BOB, RING)).toBe(false)
  })

  it('ends when the caller hung up, reading the newest event of a device', () => {
    expect(ringIsOver([left(ALICE), member(ALICE)], BOB, RING)).toBe(true)
  })

  it('goes on when the caller came back', () => {
    expect(ringIsOver([member(ALICE), left(ALICE)], BOB, RING)).toBe(false)
  })

  it('ends when the membership of the caller expired', () => {
    const expired = member(ALICE, {
      device_id: 'D',
      created_ts: 1000,
      expires: 500
    })
    expect(ringIsOver([expired], BOB, RING, 2000)).toBe(true)
  })

  it('counts from the time of the event when the membership gives none', () => {
    const recent = {
      ...member(ALICE, { device_id: 'D', expires: 500 }),
      origin_server_ts: 1800
    }
    expect(ringIsOver([recent], BOB, RING, 2000)).toBe(false)
    expect(ringIsOver([recent], BOB, RING, 2400)).toBe(true)
  })

  it('leaves out another call of the room, and a device id of no use', () => {
    const other = member(ALICE, { device_id: 'D', call_id: 'other' })
    const nameless = member(ALICE, { device_id: 7 })
    expect(ringIsOver([other], BOB, RING)).toBe(true)
    expect(ringIsOver([nameless], BOB, RING)).toBe(true)
  })

  it('counts the call of the room when the membership names it', () => {
    const named = member(ALICE, {
      device_id: 'D',
      application: 'm.call',
      call_id: ''
    })
    expect(ringIsOver([named], BOB, RING)).toBe(false)
  })

  it('keeps a membership with no expiry for 4 h after its start', () => {
    const open = {
      ...member(ALICE, { device_id: 'D', created_ts: 1000 }),
      origin_server_ts: 1000 + FOUR_HOURS
    }
    expect(ringIsOver([open], BOB, RING, 1000 + FOUR_HOURS - 1)).toBe(false)
    expect(ringIsOver([open], BOB, RING, 1000 + FOUR_HOURS)).toBe(true)
  })

  it('counts the 4 h from the time of the event when the membership gives no start', () => {
    const open = {
      ...member(ALICE, { device_id: 'D' }),
      origin_server_ts: 1000
    }
    expect(ringIsOver([open], BOB, RING, 1000 + FOUR_HOURS - 1)).toBe(false)
    expect(ringIsOver([open], BOB, RING, 1000 + FOUR_HOURS)).toBe(true)
  })

  it('ends at once a membership whose expiry is 0', () => {
    const zero = member(ALICE, { device_id: 'D', created_ts: 1000, expires: 0 })
    expect(ringIsOver([zero], BOB, RING, 1000)).toBe(true)
  })

  it('ends at the instant the membership expires, not before', () => {
    const timed = member(ALICE, {
      device_id: 'D',
      created_ts: 1000,
      expires: 500
    })
    expect(ringIsOver([timed], BOB, RING, 1499)).toBe(false)
    expect(ringIsOver([timed], BOB, RING, 1500)).toBe(true)
  })

  it('leaves out another RTC application', () => {
    const game = member(ALICE, { device_id: 'D', application: 'game' })
    expect(ringIsOver([game], BOB, RING)).toBe(true)
  })

  it('ends when the user answered on another device', () => {
    expect(ringIsOver([member(BOB), member(ALICE)], BOB, RING)).toBe(true)
  })

  it('ends when the user declined this ring on another device, under either name', () => {
    expect(ringIsOver([decline(BOB), member(ALICE)], BOB, RING)).toBe(true)
    expect(
      ringIsOver(
        [decline(BOB, RING, 'm.rtc.decline'), member(ALICE)],
        BOB,
        RING
      )
    ).toBe(true)
  })

  it('goes on when someone else declined, or the user declined another ring', () => {
    expect(ringIsOver([decline(ALICE), member(ALICE)], BOB, RING)).toBe(false)
    expect(ringIsOver([decline(BOB, '$old'), member(ALICE)], BOB, RING)).toBe(
      false
    )
  })

  it('says nothing from an empty answer', () => {
    expect(ringIsOver([], BOB, RING)).toBe(false)
  })
})

describe('what the worker sends', () => {
  const SESSION = { homeserverUrl: 'https://hs.test', accessToken: 'secret' }

  it('declines the ring, in the clear, with the token of the session', async () => {
    const send = jest.fn<Promise<Response>, [string, RequestInit?]>(() =>
      Promise.resolve(new Response('{}', { status: 200 }))
    )

    await expect(sendDecline(SESSION, '!a b', RING, send)).resolves.toBe(true)

    const [url, init] = send.mock.calls[0] ?? []
    expect(url).toMatch(
      /^https:\/\/hs\.test\/_matrix\/client\/v3\/rooms\/!a%20b\/send\/org\.matrix\.msc4310\.rtc\.decline\/./
    )
    expect(init?.method).toBe('PUT')
    expect(init?.credentials).toBe('omit')
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer secret'
    )
    expect(JSON.parse(init?.body as string)).toEqual({
      'm.relates_to': { rel_type: 'm.reference', event_id: RING }
    })
  })

  it('says a refused decline, and a network failure', async () => {
    await expect(
      sendDecline(SESSION, '!a', RING, () =>
        Promise.resolve(new Response('{}', { status: 403 }))
      )
    ).resolves.toBe(false)
    await expect(
      sendDecline(SESSION, '!a', RING, () =>
        Promise.reject(new Error('offline'))
      )
    ).resolves.toBe(false)
  })

  it('reads only the events of the call, not the state of the room', async () => {
    const send = jest.fn<Promise<Response>, [string, RequestInit?]>(() =>
      Promise.resolve(
        new Response(JSON.stringify({ chunk: [left(ALICE)] }), { status: 200 })
      )
    )

    await expect(fetchRingIsOver(SESSION, '!a', BOB, RING, send)).resolves.toBe(
      true
    )

    const url = new URL(send.mock.calls[0]?.[0] ?? '')
    expect(url.pathname).toBe('/_matrix/client/v3/rooms/!a/messages')
    expect(url.searchParams.get('dir')).toBe('b')
    const filter = JSON.parse(url.searchParams.get('filter') ?? '{}') as {
      types: string[]
    }
    expect(filter.types).toEqual(
      expect.arrayContaining([CALL_MEMBER, 'm.rtc.decline'])
    )
  })

  it('does not end a ring it could not read', async () => {
    await expect(
      fetchRingIsOver(SESSION, '!a', BOB, RING, () =>
        Promise.resolve(new Response('{}', { status: 500 }))
      )
    ).resolves.toBe(false)
    await expect(
      fetchRingIsOver(SESSION, '!a', BOB, RING, () =>
        Promise.reject(new Error('offline'))
      )
    ).resolves.toBe(false)
  })
})
