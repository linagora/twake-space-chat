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
