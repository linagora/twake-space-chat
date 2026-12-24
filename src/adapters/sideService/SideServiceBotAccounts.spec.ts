import { answer } from '@/test/http'

import { SideServiceBotAccounts } from './SideServiceBotAccounts'

const BOT = '@bot.alice.hermes:localhost'
const ENCODED = encodeURIComponent(BOT)

describe('SideServiceBotAccounts', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  let authorization: string | null
  let port: SideServiceBotAccounts

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
    authorization = 'Bearer sso-token'
    port = new SideServiceBotAccounts('https://side', () =>
      Promise.resolve(authorization)
    )
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  function sent(index = 0): {
    url: string
    method: string
    authorization: string | null
    body: unknown
  } {
    const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit]
    const headers = new Headers(init.headers)
    return {
      url,
      method: init.method ?? 'GET',
      authorization: headers.get('authorization'),
      body:
        typeof init.body === 'string'
          ? (JSON.parse(init.body) as unknown)
          : undefined
    }
  }

  it('lists the bots with GET /bots, keeping the id and the name', async () => {
    fetchMock.mockResolvedValue(
      answer(200, [{ userId: BOT, name: 'Hermes', extra: 1 }])
    )

    expect(await port.fetchBots()).toEqual({
      ok: true,
      bots: [{ userId: BOT, name: 'Hermes' }]
    })
    expect(sent()).toMatchObject({
      url: 'https://side/bots',
      method: 'GET',
      authorization: 'Bearer sso-token'
    })
  })

  it.each(['identity_changed', 'backup_changed', 'unknown_device'])(
    'reads a suspended bot and why it was suspended (%s)',
    async suspendedReason => {
      fetchMock.mockResolvedValue(
        answer(200, [
          { userId: BOT, name: 'Hermes', status: 'suspended', suspendedReason }
        ])
      )

      expect(await port.fetchBots()).toEqual({
        ok: true,
        bots: [
          { userId: BOT, name: 'Hermes', status: 'suspended', suspendedReason }
        ]
      })
    }
  )

  it('keeps an active bot as { userId, name }, with a status « active » or an unknown one', async () => {
    fetchMock.mockResolvedValue(
      answer(200, [
        { userId: BOT, name: 'Hermes', status: 'active' },
        { userId: '@bot.alice.b:localhost', name: 'B', status: 'frozen' },
        {
          userId: '@bot.alice.c:localhost',
          name: 'C',
          suspendedReason: 'unknown_device'
        }
      ])
    )

    expect(await port.fetchBots()).toEqual({
      ok: true,
      bots: [
        { userId: BOT, name: 'Hermes' },
        { userId: '@bot.alice.b:localhost', name: 'B' },
        { userId: '@bot.alice.c:localhost', name: 'C' }
      ]
    })
  })

  it('drops an entry of the list that has no id or no name', async () => {
    fetchMock.mockResolvedValue(
      answer(200, [
        { userId: BOT },
        { name: 'x' },
        7,
        { userId: BOT, name: 'Ok' }
      ])
    )

    expect(await port.fetchBots()).toEqual({
      ok: true,
      bots: [{ userId: BOT, name: 'Ok' }]
    })
  })

  it('says a deployment without bots is unsupported (404 M_NOT_FOUND)', async () => {
    fetchMock.mockResolvedValue(
      answer(404, { errcode: 'M_NOT_FOUND', error: 'Not found' })
    )

    expect(await port.fetchBots()).toEqual({ ok: false, error: 'unsupported' })
  })

  it('creates a bot with POST /bots {slug, name} and gives its supervision credentials', async () => {
    fetchMock.mockResolvedValue(
      answer(201, {
        userId: BOT,
        supervision: { accessToken: 'sup-token', deviceId: 'SUPERVISION' }
      })
    )

    expect(await port.createBot({ slug: 'hermes', name: 'Hermes' })).toEqual({
      ok: true,
      userId: BOT,
      supervision: { accessToken: 'sup-token', deviceId: 'SUPERVISION' }
    })
    expect(sent()).toMatchObject({
      url: 'https://side/bots',
      method: 'POST',
      authorization: 'Bearer sso-token',
      body: { slug: 'hermes', name: 'Hermes' }
    })
  })

  it('maps the quota (409 APP.TWAKE.BOT_QUOTA) and a slug taken (409 M_USER_IN_USE) apart', async () => {
    fetchMock.mockResolvedValueOnce(
      answer(409, { errcode: 'APP.TWAKE.BOT_QUOTA', error: 'Quota' })
    )
    fetchMock.mockResolvedValueOnce(
      answer(409, { errcode: 'M_USER_IN_USE', error: 'Taken' })
    )

    expect(await port.createBot({ slug: 'a1', name: 'A' })).toEqual({
      ok: false,
      error: 'quota_reached'
    })
    expect(await port.createBot({ slug: 'a1', name: 'A' })).toEqual({
      ok: false,
      error: 'slug_taken'
    })
  })

  it('does not take a creation without credentials for a success', async () => {
    fetchMock.mockResolvedValue(answer(201, { userId: BOT }))

    expect(await port.createBot({ slug: 'hermes', name: 'Hermes' })).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })

  it('renames with PUT /bots/:userId/name {name}', async () => {
    fetchMock.mockResolvedValue(answer(204))

    expect(await port.renameBot(BOT, 'Hermes 2')).toEqual({ ok: true })
    expect(sent()).toMatchObject({
      url: `https://side/bots/${ENCODED}/name`,
      method: 'PUT',
      authorization: 'Bearer sso-token',
      body: { name: 'Hermes 2' }
    })
  })

  it('asks the token of the agent with POST /bots/:userId/agent {identityReady: true}', async () => {
    fetchMock.mockResolvedValue(
      answer(201, { accessToken: 'agent-token', deviceId: 'AGENT' })
    )

    expect(await port.issueAgentToken(BOT)).toEqual({
      ok: true,
      accessToken: 'agent-token',
      deviceId: 'AGENT'
    })
    expect(sent()).toMatchObject({
      url: `https://side/bots/${ENCODED}/agent`,
      method: 'POST',
      authorization: 'Bearer sso-token',
      body: { identityReady: true }
    })
  })

  it('asks for a supervision device with POST /bots/:userId/supervision and reads its credentials', async () => {
    fetchMock.mockResolvedValue(
      answer(201, { accessToken: 'syt_sup', deviceId: 'SUPERVISION_AB12CD34' })
    )

    expect(await port.superviseBot(BOT)).toEqual({
      ok: true,
      accessToken: 'syt_sup',
      deviceId: 'SUPERVISION_AB12CD34'
    })
    expect(sent()).toMatchObject({
      url: `https://side/bots/${ENCODED}/supervision`,
      method: 'POST',
      authorization: 'Bearer sso-token'
    })
  })

  it('says request_failed when the supervision answer has no credentials', async () => {
    fetchMock.mockResolvedValue(
      answer(201, { deviceId: 'SUPERVISION_AB12CD34' })
    )

    expect(await port.superviseBot(BOT)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })

  it.each([
    [404, 'not_found'],
    [429, 'rate_limited'],
    [500, 'request_failed']
  ])('maps a %i of the supervision to %s', async (status, error) => {
    fetchMock.mockResolvedValue(answer(status, {}))

    expect(await port.superviseBot(BOT)).toEqual({ ok: false, error })
  })

  it('asks for the sign-in when there is no token to send the supervision with', async () => {
    authorization = null

    expect(await port.superviseBot(BOT)).toEqual({
      ok: false,
      error: 'signin_required'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['a 409 of an unknown errcode', { errcode: 'M_UNKNOWN' }],
    ['a 409 without errcode', { error: 'Conflict' }]
  ])(
    'says request_failed, not slug_taken, for %s on create',
    async (_name, body) => {
      fetchMock.mockResolvedValue(answer(409, body))

      expect(await port.createBot({ slug: 'a1', name: 'A' })).toEqual({
        ok: false,
        error: 'request_failed'
      })
    }
  )

  it('says request_failed for an unknown 409 on the token, the rename and the removal', async () => {
    fetchMock.mockResolvedValue(answer(409, { errcode: 'M_UNKNOWN' }))
    const failed = { ok: false, error: 'request_failed' }

    expect(await port.issueAgentToken(BOT)).toEqual(failed)
    expect(await port.renameBot(BOT, 'X')).toEqual(failed)
    expect(await port.removeBot(BOT)).toEqual(failed)
  })

  it('says the encryption of the bot is not ready (409 APP.TWAKE.BOT_IDENTITY_NOT_READY)', async () => {
    fetchMock.mockResolvedValue(
      answer(409, {
        errcode: 'APP.TWAKE.BOT_IDENTITY_NOT_READY',
        error: 'No backup'
      })
    )

    expect(await port.issueAgentToken(BOT)).toEqual({
      ok: false,
      error: 'identity_not_ready'
    })
  })

  it.each(['identity_changed', 'backup_changed', 'unknown_device'])(
    'says the bot was suspended, and never reads the reason from the message (409 APP.TWAKE.BOT_SUSPENDED, %s)',
    async reason => {
      fetchMock.mockResolvedValue(
        answer(409, {
          errcode: 'APP.TWAKE.BOT_SUSPENDED',
          error: `Suspended: ${reason}`,
          reason
        })
      )

      expect(await port.issueAgentToken(BOT)).toEqual({
        ok: false,
        error: 'suspended'
      })
    }
  )

  it('suspends the agent with DELETE /bots/:userId/agent', async () => {
    fetchMock.mockResolvedValue(answer(204))

    expect(await port.suspendBot(BOT)).toEqual({ ok: true })
    expect(sent()).toMatchObject({
      url: `https://side/bots/${ENCODED}/agent`,
      method: 'DELETE',
      authorization: 'Bearer sso-token'
    })
  })

  it('removes the bot with DELETE /bots/:userId', async () => {
    fetchMock.mockResolvedValue(answer(204))

    expect(await port.removeBot(BOT)).toEqual({ ok: true })
    expect(sent()).toMatchObject({
      url: `https://side/bots/${ENCODED}`,
      method: 'DELETE',
      authorization: 'Bearer sso-token'
    })
  })

  it('answers not_found to a bot the owner does not have (404)', async () => {
    fetchMock.mockResolvedValue(answer(404, { errcode: 'M_NOT_FOUND' }))

    expect(await port.removeBot(BOT)).toEqual({ ok: false, error: 'not_found' })
  })

  it('answers rate_limited to a 429, without asking again by itself', async () => {
    fetchMock.mockResolvedValue(
      answer(429, { errcode: 'M_LIMIT_EXCEEDED' }, { 'retry-after': '3' })
    )

    expect(await port.issueAgentToken(BOT)).toEqual({
      ok: false,
      error: 'rate_limited'
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([500, 502, 403])('answers request_failed to a %i', async status => {
    fetchMock.mockResolvedValue(answer(status, {}))

    expect(await port.suspendBot(BOT)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })

  it('answers request_failed when the network fails, and never throws', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    expect(await port.fetchBots()).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })

  // A gateway with no /bots route answers 404 without CORS headers, which the
  // browser reports as a network failure: only an opaque request tells them apart.
  it('says a deployment without bots is unsupported when GET /bots fails as a network error but the server answers a no-cors request', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValueOnce({ type: 'opaque', status: 0, ok: false })

    expect(await port.fetchBots()).toEqual({ ok: false, error: 'unsupported' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sent(1)).toMatchObject({
      url: 'https://side/bots',
      method: 'GET',
      authorization: null
    })
    expect(fetchMock.mock.calls[1]).toMatchObject([
      'https://side/bots',
      { mode: 'no-cors' }
    ])
  })

  it('does not take a GET /bots that timed out for a deployment without bots, and asks only once', async () => {
    fetchMock.mockRejectedValueOnce(
      new DOMException('The operation timed out', 'TimeoutError')
    )
    fetchMock.mockResolvedValue({ type: 'opaque', status: 0, ok: false })

    expect(await port.fetchBots()).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([403, 502])(
    'keeps a readable %i of GET /bots as request_failed, and asks only once',
    async status => {
      fetchMock.mockResolvedValue(answer(status, {}))

      expect(await port.fetchBots()).toEqual({
        ok: false,
        error: 'request_failed'
      })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  )

  it.each<[string, () => Promise<unknown>]>([
    ['createBot', () => port.createBot({ slug: 'hermes', name: 'Hermes' })],
    ['renameBot', () => port.renameBot(BOT, 'Hermes 2')],
    ['issueAgentToken', () => port.issueAgentToken(BOT)],
    ['superviseBot', () => port.superviseBot(BOT)],
    ['suspendBot', () => port.suspendBot(BOT)],
    ['removeBot', () => port.removeBot(BOT)]
  ])(
    'sends no second request when %s fails as a network error',
    async (_name, call) => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      fetchMock.mockResolvedValue({ type: 'opaque', status: 0, ok: false })

      expect(await call()).toEqual({ ok: false, error: 'request_failed' })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  )

  it('sends nothing without a session of the Twake SSO, and says the sign-in is missing', async () => {
    authorization = null

    expect(await port.fetchBots()).toEqual({
      ok: false,
      error: 'signin_required'
    })
    expect(await port.createBot({ slug: 'hermes', name: 'Hermes' })).toEqual({
      ok: false,
      error: 'signin_required'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
