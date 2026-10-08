import {
  forgetPersistentSession,
  readPersistentSession,
  storePersistentSession,
  type SessionVault
} from './persistentSession'

const makeVault = (): SessionVault & { items: Map<string, unknown> } => {
  const items = new Map<string, unknown>()
  return {
    items,
    get: key => Promise.resolve(items.get(key)),
    set: (key, value) => {
      items.set(key, value)
      return Promise.resolve()
    },
    delete: key => {
      items.delete(key)
      return Promise.resolve()
    }
  }
}

const SESSION = {
  homeserverUrl: 'https://matrix.linagora.com',
  userId: '@a:linagora.com',
  deviceId: 'DEV',
  accessToken: 'syt_secret_token'
}

describe('the persistent session', () => {
  it('comes back once the tabs closed, for its homeserver only', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)

    expect(await readPersistentSession(vault, SESSION.homeserverUrl)).toEqual(
      SESSION
    )
    expect(
      await readPersistentSession(vault, 'https://other.example.com')
    ).toBe(null)
  })

  it('is sealed: the token is nowhere in clear, the key cannot leave', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)
    const sealed = vault.items.get(`session:${SESSION.homeserverUrl}`) as {
      data: ArrayBuffer
    }

    expect(new TextDecoder().decode(sealed.data)).not.toContain('syt_')
    expect((vault.items.get('key') as CryptoKey).extractable).toBe(false)
  })

  it('never fails the sign-in when the browser refuses the storage', async () => {
    const vault = makeVault()
    vault.set = () => Promise.reject(new Error('denied'))

    await expect(
      storePersistentSession(vault, SESSION)
    ).resolves.toBeUndefined()
    expect(await readPersistentSession(vault, SESSION.homeserverUrl)).toBe(null)
  })

  it('is gone once forgotten, and unreadable under another key', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)
    await forgetPersistentSession(vault, SESSION.homeserverUrl)
    expect(await readPersistentSession(vault, SESSION.homeserverUrl)).toBe(null)

    await storePersistentSession(vault, SESSION)
    const other = makeVault()
    await storePersistentSession(other, SESSION)
    vault.items.set('key', other.items.get('key'))
    expect(await readPersistentSession(vault, SESSION.homeserverUrl)).toBe(null)
  })
})
