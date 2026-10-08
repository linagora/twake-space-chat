import { answer } from '@/test/http'

import { TomBotProvisioning } from './TomBotProvisioning'

const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'HERMES',
  masterKey: 'key'
}
const MY_BOT_URL = 'https://tom/_twake/v1/bots/me'
const HOME_URL = 'https://tom/_twake/v1/bots/me/home'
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

function provisioning(): TomBotProvisioning {
  return new TomBotProvisioning('https://tom', () => 'Bearer t', TIMING)
}

/** With the waits of the app: the tests that use it run a fake clock. */
function provisioningOfTheApp(): TomBotProvisioning {
  return new TomBotProvisioning('https://tom', () => 'Bearer t')
}

describe('TomBotProvisioning', () => {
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
    })

    it('tries again while ToM answers 503, until the bot is ready', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().fetchMyBot()).resolves.toEqual(BOT)
      expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it('creates the assistant with a POST that carries the timezone of the browser', async () => {
      fetchMock.mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().ensureMyBot()).resolves.toEqual(BOT)
      const [[url, init]] = fetchMock.mock.calls as [
        [string, { method: string; body: string }]
      ]
      expect([init.method, url, JSON.parse(init.body)]).toEqual([
        'POST',
        MY_BOT_URL,
        { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
      ])
    })

    it('asks ToM once: the bot it gave comes back without a request', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(200, BOT)))
      const tom = provisioning()

      // Two screens at once, then another one later
      const atOnce = await Promise.all([tom.fetchMyBot(), tom.fetchMyBot()])
      const later = await tom.fetchMyBot()

      expect([...atOnce, later]).toEqual([BOT, BOT, BOT])
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('asks ToM again once the bot it gave is forgotten', async () => {
      const rotated = { ...BOT, deviceId: 'HERMES2', masterKey: 'key2' }
      fetchMock
        .mockResolvedValueOnce(answer(200, BOT))
        .mockResolvedValueOnce(answer(200, rotated))
      const tom = provisioning()

      await expect(tom.fetchMyBot()).resolves.toEqual(BOT)
      tom.forgetMyBot()

      await expect(tom.fetchMyBot()).resolves.toEqual(rotated)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('asks again later when ToM gave no bot', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(422))
        .mockResolvedValueOnce(answer(200, BOT))
      const tom = provisioning()

      await expect(tom.fetchMyBot()).resolves.toBeNull()
      await expect(tom.fetchMyBot()).resolves.toEqual(BOT)
    })

    it('tries a 503 again a moment later, as ToM sends no Retry-After', async () => {
      jest.useFakeTimers()
      fetchMock
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(200, BOT))

      const asking = provisioningOfTheApp().fetchMyBot()
      await jest.advanceTimersByTimeAsync(2_000)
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

    it('gives null after its last try while ToM answers 503', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(503)))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(TIMING.maxAttempts)
    })

    it('tries a 502 once more, never twice', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(502)))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('does not try again when ToM refuses (422)', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(answer(422, { errcode: 'M_UNPROCESSABLE' }))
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

    it('says at once that the user has no assistant yet (404 M_BOT_NOT_FOUND)', async () => {
      fetchMock.mockResolvedValue(answer(404, { errcode: 'M_BOT_NOT_FOUND' }))
      await expect(provisioning().fetchMyBot()).resolves.toBe('not_activated')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('gives null at once when ToM has no assistants (404)', async () => {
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
    it('gives ToM a room once: never again after its 204', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(204)))
      const tom = provisioning()

      await tom.saveHomeRoom(ROOM_ID)
      await tom.saveHomeRoom(ROOM_ID)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [[url, init]] = fetchMock.mock.calls as [[string, { body: string }]]
      expect(url).toBe(HOME_URL)
      expect(JSON.parse(init.body)).toEqual({ room_id: ROOM_ID })
    })

    it('tries again while ToM answers 503 for the room, then never again', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(204))
      const tom = provisioning()

      await tom.saveHomeRoom(ROOM_ID)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      await tom.saveHomeRoom(ROOM_ID)

      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('does not try again when ToM refuses the room (422)', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(422)))
      await provisioning().saveHomeRoom(ROOM_ID)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  it('says the bot waits for its recovery, and waits for it once asked', async () => {
    const recovery = answer(422, { errcode: 'M_BOT_RECOVERY_NEEDED' })
    const tom = provisioning()
    fetchMock.mockResolvedValueOnce(recovery.clone())
    await expect(tom.fetchMyBot()).resolves.toBe('recovery_needed')

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }))
    await expect(tom.saveRecovery()).resolves.toBe(true)
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://tom/_twake/v1/bots/me/recover',
      expect.anything()
    )

    fetchMock
      .mockResolvedValueOnce(recovery.clone())
      .mockResolvedValueOnce(answer(200, BOT))
    await expect(tom.fetchMyBot()).resolves.toEqual(BOT)
  })

  it('gives null on another 422, and false when ToM refuses the recovery', async () => {
    fetchMock.mockResolvedValueOnce(answer(422, { errcode: 'M_UNPROCESSABLE' }))
    await expect(provisioning().fetchMyBot()).resolves.toBeNull()
    fetchMock.mockResolvedValueOnce(answer(404))
    await expect(provisioning().saveRecovery()).resolves.toBe(false)
  })
})
