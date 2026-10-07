import { TomBotProvisioning } from './TomBotProvisioning'

const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'HERMES',
  masterKey: 'key'
}
const TIMING = { requestTimeoutMs: 50, retryDelayMs: 10, retryBudgetMs: 200 }

function answer(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), { status })
}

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

describe('TomBotProvisioning', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  describe('the assistant', () => {
    it('tries again while ToM answers 503, until the bot is ready', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(503))
        .mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().fetchMyBot()).resolves.toEqual(BOT)
      expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it('sends the timezone of the browser', async () => {
      fetchMock.mockResolvedValueOnce(answer(200, BOT))
      await provisioning().fetchMyBot()
      const [[, init]] = fetchMock.mock.calls as [[string, { body: string }]]
      expect(JSON.parse(init.body)).toEqual({
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
      })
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

    it('asks again later when ToM gave no bot', async () => {
      fetchMock
        .mockResolvedValueOnce(answer(422))
        .mockResolvedValueOnce(answer(200, BOT))
      const tom = provisioning()

      await expect(tom.fetchMyBot()).resolves.toBeNull()
      await expect(tom.fetchMyBot()).resolves.toEqual(BOT)
    })

    it('tries again when a request times out', async () => {
      fetchMock.mockImplementationOnce(hang)
      fetchMock.mockResolvedValueOnce(answer(200, BOT))
      await expect(provisioning().fetchMyBot()).resolves.toEqual(BOT)
      expect(fetchMock).toHaveBeenCalledTimes(2)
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

    it('gives null once the budget is spent on 503', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(answer(503)))
      await expect(provisioning().fetchMyBot()).resolves.toBeNull()
      expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
    })
  })
})
