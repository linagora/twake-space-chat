import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { answer } from '@/test/http'

import { SideServiceBotProvisioning } from './SideServiceBotProvisioning'

const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'DEVICE',
  masterKey: 'key'
}
const MY_BOT_URL = 'https://side/assistants/me'
const HOME_URL = `${MY_BOT_URL}/home`
const ROOM_ID = '!dm:localhost'
const TIMING = { requestTimeoutMs: 50, retryDelayMs: 10, maxAttempts: 4 }

/** A request that only ends when its signal aborts it, as `fetch` does. */
function hang(_url: unknown, init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(init.signal?.reason as Error)
    })
  })
}

const openId = (): OpenIdFetch =>
  new OpenIdFetch(() =>
    Promise.resolve({
      access_token: 'openid',
      expires_in: 3600,
      matrix_server_name: 'localhost'
    })
  )

function provisioning(): SideServiceBotProvisioning {
  return new SideServiceBotProvisioning('https://side', openId(), TIMING)
}

/** With the waits of the app: the tests that use it run a fake clock. */
function provisioningOfTheApp(): SideServiceBotProvisioning {
  return new SideServiceBotProvisioning('https://side', openId())
}

describe('SideServiceBotProvisioning', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
    jest.useRealTimers()
  })

  describe('the assistant', () => {
    it('reads the assistant with a GET, which never creates it', async () => {
      fetchMock.mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().fetchMyBot()).resolves.toEqual(BOT)
      const [[url, init]] = fetchMock.mock.calls as [[string, RequestInit]]
      expect([init.method, url]).toEqual(['GET', MY_BOT_URL])
      expect(init.headers).toEqual({
        authorization: 'Bearer openid',
        'x-matrix-server-name': 'localhost'
      })
    })

    it('tries again while the harness answers 503, until the bot is ready', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().fetchMyBot()).resolves.toEqual(BOT)
      expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it('creates the assistant with a PUT that carries the timezone of the browser', async () => {
      fetchMock.mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().ensureMyBot()).resolves.toEqual(BOT)
      const [[url, init]] = fetchMock.mock.calls as [
        [string, { method: string; body: string }]
      ]
      expect([init.method, url, JSON.parse(init.body)]).toEqual([
        'PUT',
        MY_BOT_URL,
        { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
      ])
    })

    it('asks the harness once: the bot it gave comes back without a request', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(200, BOT)))
      const harness = provisioning()

      // Two screens at once, then another one later
      const atOnce = await Promise.all([
        harness.fetchMyBot(),
        harness.fetchMyBot()
      ])
      const later = await harness.fetchMyBot()

      expect([...atOnce, later]).toEqual([BOT, BOT, BOT])
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('asks the harness again once the bot it gave is forgotten', async () => {
      const rotated = { ...BOT, deviceId: 'DEVICE2', masterKey: 'key2' }
      fetchMock
        .mockResolvedValueOnce(answer(200, BOT))
        .mockResolvedValueOnce(answer(200, rotated))
      const harness = provisioning()

      await expect(harness.fetchMyBot()).resolves.toEqual(BOT)
      harness.forgetMyBot()

      await expect(harness.fetchMyBot()).resolves.toEqual(rotated)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('asks again later when the harness gave no bot', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(422))
        .mockResolvedValueOnce(answer(200, BOT))
      const harness = provisioning()

      await expect(harness.fetchMyBot()).resolves.toBeNull()
      await expect(harness.fetchMyBot()).resolves.toEqual(BOT)
    })

    it('tries a 503 again after 5 s when it has no Retry-After', async () => {
      jest.useFakeTimers()
      fetchMock
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(200, BOT))

      const asking = provisioningOfTheApp().fetchMyBot()
      await jest.advanceTimersByTimeAsync(4_000)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await jest.advanceTimersByTimeAsync(1_000)

      expect(fetchMock).toHaveBeenCalledTimes(2)
      await expect(asking).resolves.toEqual(BOT)
    })

    it('waits as long as the Retry-After of a 503 asks', async () => {
      jest.useFakeTimers()
      fetchMock
        .mockResolvedValueOnce(answer(503, {}, { 'retry-after': '4' }))
        .mockResolvedValueOnce(answer(200, BOT))

      const asking = provisioningOfTheApp().fetchMyBot()
      await jest.advanceTimersByTimeAsync(3_999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await jest.advanceTimersByTimeAsync(1)

      expect(fetchMock).toHaveBeenCalledTimes(2)
      await expect(asking).resolves.toEqual(BOT)
    })

    it('waits as long as the Retry-After of a 429 asks', async () => {
      jest.useFakeTimers()
      fetchMock
        .mockResolvedValueOnce(answer(429, {}, { 'retry-after': '4' }))
        .mockResolvedValueOnce(answer(200, BOT))

      const asking = provisioningOfTheApp().fetchMyBot()
      await jest.advanceTimersByTimeAsync(3_999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await jest.advanceTimersByTimeAsync(1)

      expect(fetchMock).toHaveBeenCalledTimes(2)
      await expect(asking).resolves.toEqual(BOT)
    })

    it('gives null after its last try while the answer is 503', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(503)))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(TIMING.maxAttempts)
    })

    it('tries a 502 once more, never twice', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(502)))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('does not try again when the harness refuses (422)', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(answer(422, { error: 'owner not on the homeserver' }))
      )
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('tries again when a request times out', async () => {
      fetchMock.mockImplementationOnce(hang)
      fetchMock.mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().fetchMyBot()).resolves.toEqual(BOT)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('says at once that the user has no assistant yet (404 no assistant)', async () => {
      fetchMock.mockResolvedValue(answer(404, { error: 'no assistant' }))
      await expect(provisioning().fetchMyBot()).resolves.toBe('not_activated')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('gives null at once on another 404', async () => {
      fetchMock.mockResolvedValue(answer(404))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('gives null at once on a network error', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('the home room of the assistant', () => {
    it('gives the harness a room once: never again after its 204', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(204)))
      const harness = provisioning()

      await harness.saveHomeRoom(ROOM_ID)
      await harness.saveHomeRoom(ROOM_ID)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [[url, init]] = fetchMock.mock.calls as [
        [string, { body: string; method: string }]
      ]
      expect([init.method, url]).toEqual(['PUT', HOME_URL])
      expect(JSON.parse(init.body)).toEqual({ roomId: ROOM_ID })
    })

    it('tries again while the assistant has not joined the room, then never again', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(409, { error: 'not a member' }))
        .mockResolvedValueOnce(answer(204))
      const harness = provisioning()

      await harness.saveHomeRoom(ROOM_ID)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      await harness.saveHomeRoom(ROOM_ID)

      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('gives up on a room that is not a direct room, and tries it again later', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(409, { error: 'not a direct room' }))
        .mockResolvedValueOnce(answer(204))
      const harness = provisioning()

      await harness.saveHomeRoom(ROOM_ID)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await harness.saveHomeRoom(ROOM_ID)

      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('does not try again when the user has no assistant (404)', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(answer(404, { error: 'no assistant' }))
      )
      await provisioning().saveHomeRoom(ROOM_ID)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  it('says the bot waits for its recovery, and waits for it once asked', async () => {
    const recovery = answer(409, { error: 'recovery_needed' })
    const harness = provisioning()
    fetchMock.mockResolvedValueOnce(recovery.clone())
    await expect(harness.fetchMyBot()).resolves.toBe('recovery_needed')

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }))
    await expect(harness.saveRecovery()).resolves.toBe(true)
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${MY_BOT_URL}/recover`,
      expect.objectContaining({ method: 'POST' })
    )

    fetchMock
      .mockResolvedValueOnce(recovery.clone())
      .mockResolvedValueOnce(answer(200, BOT))
    await expect(harness.fetchMyBot()).resolves.toEqual(BOT)
  })

  it('gives null on another 409, and false when the harness refuses the recovery', async () => {
    fetchMock.mockResolvedValueOnce(answer(409, { error: 'not a member' }))
    await expect(provisioning().fetchMyBot()).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockResolvedValueOnce(answer(404))
    await expect(provisioning().saveRecovery()).resolves.toBe(false)
  })
})
