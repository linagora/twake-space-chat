import {
  forgetSession,
  readRetryAfterSeconds,
  readStoredSession,
  storeSession
} from './sessionStore'

const makeStorage = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => {
  const items = new Map<string, string>()
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: key => {
      items.delete(key)
    }
  }
}

const SESSION = {
  homeserverUrl: 'https://matrix.linagora.com',
  userId: '@a:linagora.com',
  deviceId: 'DEV',
  accessToken: 'syt_x'
}

describe('the stored session', () => {
  it('comes back after a reload, for its homeserver only', () => {
    const storage = makeStorage()
    storeSession(storage, SESSION)

    expect(readStoredSession(storage, SESSION.homeserverUrl)).toEqual(SESSION)
    expect(readStoredSession(storage, 'https://other.example.com')).toBe(null)
  })

  it('is gone once forgotten, and ignores what it cannot read', () => {
    const storage = makeStorage()
    storeSession(storage, SESSION)
    forgetSession(storage, SESSION.homeserverUrl)
    storage.setItem('twake-chat.matrix.session:https://x.org', '{bad json')

    expect(readStoredSession(storage, SESSION.homeserverUrl)).toBe(null)
    expect(readStoredSession(storage, 'https://x.org')).toBe(null)
  })
})

describe('readRetryAfterSeconds', () => {
  it('reads the delay of a 429, and nothing for other errors', () => {
    expect(
      readRetryAfterSeconds({ httpStatus: 429, data: { retry_after_ms: 4200 } })
    ).toBe(5)
    expect(readRetryAfterSeconds({ httpStatus: 429, data: {} })).toBe(60)
    expect(readRetryAfterSeconds({ httpStatus: 403 })).toBe(null)
    expect(readRetryAfterSeconds(new Error('x'))).toBe(null)
  })
})
