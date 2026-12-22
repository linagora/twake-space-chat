import type { MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'

const TYPE = 'app.twake.bot.scopes'
const HERMES = '@bot.alice.hermes:localhost'

const clientWith = (
  stored: Record<string, unknown>,
  setAccountData: jest.Mock = jest.fn((type: string, content: unknown) => {
    stored[type] = content
    return Promise.resolve({})
  })
): MatrixClient =>
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  ({
    getAccountData: (type: string) =>
      type in stored ? { getContent: () => stored[type] } : undefined,
    setAccountData
  }) as unknown as MatrixClient

const prefsWith = (
  stored: Record<string, unknown>,
  setAccountData?: jest.Mock
): MatrixAccountPrefs =>
  new MatrixAccountPrefs(clientWith(stored, setAccountData), () => undefined)

describe('the channels of the bots, read from the account data of the owner', () => {
  it('is empty for an account that limited no bot', async () => {
    expect(await prefsWith({}).fetchBotScopes()).toEqual({})
  })

  it('reads the rooms of each bot', async () => {
    const stored = { [TYPE]: { [HERMES]: { rooms: ['!a:localhost'] } } }

    expect(await prefsWith(stored).fetchBotScopes()).toEqual({
      [HERMES]: { rooms: ['!a:localhost'] }
    })
  })

  it.each<[string, unknown]>([
    ['a string', 'all'],
    ['nothing', null],
    ['a list', []]
  ])('is empty for malformed content: %s', async (_case, content) => {
    expect(await prefsWith({ [TYPE]: content }).fetchBotScopes()).toEqual({})
  })

  it('drops an entry without a list of rooms, never reading it as « no room »', async () => {
    const stored = {
      [TYPE]: { [HERMES]: { rooms: 'x' }, '@bot.alice.atlas:localhost': {} }
    }

    expect(await prefsWith(stored).fetchBotScopes()).toEqual({})
  })
})

describe('the channels of the bots, saved', () => {
  it('writes the map under app.twake.bot.scopes, and reads it back', async () => {
    const stored: Record<string, unknown> = {}
    const prefs = prefsWith(stored)

    expect(
      await prefs.saveBotScopes({ [HERMES]: { rooms: ['!a:localhost'] } })
    ).toEqual({ ok: true })

    expect(stored[TYPE]).toEqual({ [HERMES]: { rooms: ['!a:localhost'] } })
    expect(await prefs.fetchBotScopes()).toEqual({
      [HERMES]: { rooms: ['!a:localhost'] }
    })
  })

  it('says the request failed when the server refuses the write', async () => {
    const prefs = prefsWith(
      {},
      jest.fn(() => Promise.reject(new Error('M_FORBIDDEN')))
    )

    expect(await prefs.saveBotScopes({ [HERMES]: { rooms: [] } })).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(await prefs.fetchBotScopes()).toEqual({})
  })
})
