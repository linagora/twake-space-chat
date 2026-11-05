import { EventType, MatrixEvent, type MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs, readIgnoredUsers } from './MatrixAccountPrefs'

const setIgnoredUsers = jest.fn().mockResolvedValue(undefined)

const clientWith = (ignored: unknown): MatrixClient =>
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  ({
    getAccountData: () => ({ getContent: () => ({ ignored_users: ignored }) }),
    setIgnoredUsers
  }) as unknown as MatrixClient

describe('the ignored users', () => {
  it('keeps the Matrix ids that are keys of an object', () => {
    expect(
      readIgnoredUsers(clientWith({ '@bob:localhost': {}, junk: {} }))
    ).toEqual(['@bob:localhost'])
  })

  it('reads a malformed list (a string, an array) as empty', () => {
    expect(readIgnoredUsers(clientWith('@bob:localhost'))).toEqual([])
    expect(readIgnoredUsers(clientWith(['@bob:localhost']))).toEqual([])
  })

  it('never writes the indexes of a malformed list back', async () => {
    const client = clientWith('@bob:localhost')
    const prefs = new MatrixAccountPrefs(client, () => undefined)
    expect(prefs.isIgnored('@bob:localhost')).toBe(false)
    await prefs.saveIgnoredUser('@carl:localhost', false)
    expect(setIgnoredUsers).toHaveBeenCalledWith([])
  })
})

describe('the declined calls', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('adds the room to what the account data holds', async () => {
    const setAccountData = jest.fn().mockResolvedValue(undefined)
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    const client = {
      getAccountData: () => ({ getContent: () => ({ '!old': 1 }) }),
      getRoom: () => null,
      setAccountData
    } as unknown as MatrixClient
    const prefs = new MatrixAccountPrefs(client, () => undefined)
    jest.spyOn(Date, 'now').mockReturnValue(5)

    expect(await prefs.saveDeclinedCall('!room')).toEqual({ ok: true })

    expect(setAccountData).toHaveBeenCalledWith(
      'app.twake.chat.declined_calls',
      { '!old': 1, '!room': 5 }
    )
  })

  it('keeps the date of the ring, from the server: a late clock makes no missed call', async () => {
    const setAccountData = jest.fn().mockResolvedValue(undefined)
    const ring = new MatrixEvent({
      event_id: '$ring',
      sender: '@bob:t',
      type: EventType.RTCNotification,
      origin_server_ts: 1_000,
      content: { notification_type: 'ring', sender_ts: 1_000, lifetime: 60_000 }
    })
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    const client = {
      getAccountData: () => undefined,
      getRoom: () => ({ getLiveTimeline: () => ({ getEvents: () => [ring] }) }),
      getUserId: () => '@me:t',
      setAccountData
    } as unknown as MatrixClient
    const prefs = new MatrixAccountPrefs(client, () => undefined)
    jest.spyOn(Date, 'now').mockReturnValue(5)

    await prefs.saveDeclinedCall('!room')

    expect(setAccountData).toHaveBeenCalledWith(
      'app.twake.chat.declined_calls',
      { '!room': 1_000 }
    )
  })

  it('says when the server refused', async () => {
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    const client = {
      getAccountData: () => undefined,
      getRoom: () => null,
      setAccountData: jest.fn().mockRejectedValue(new Error('down'))
    } as unknown as MatrixClient
    const prefs = new MatrixAccountPrefs(client, () => undefined)

    expect(await prefs.saveDeclinedCall('!room')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
