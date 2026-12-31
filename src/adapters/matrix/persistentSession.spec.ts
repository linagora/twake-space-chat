import {
  createStoreKey,
  forgetPersistentSession,
  forgetStoreKey,
  readStoreKey,
  readPersistentSessions,
  saveActiveSession,
  scopedSessionVault,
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

const BOB = {
  homeserverUrl: 'https://matrix.example.org',
  userId: '@bob:example.org',
  deviceId: 'BOBDEV',
  accessToken: 'syt_bob'
}

describe('the persistent session', () => {
  it('comes back once the tabs closed', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)

    expect(await readPersistentSessions(vault)).toEqual({
      accounts: [SESSION],
      active: SESSION.userId
    })
  })

  it('keeps one session per account, in the order they came, and the one on screen', async () => {
    const vault = makeVault()
    const otherOfSameServer = { ...SESSION, userId: '@b:linagora.com' }
    await storePersistentSession(vault, SESSION)
    await storePersistentSession(vault, BOB)
    await storePersistentSession(vault, otherOfSameServer)
    await saveActiveSession(vault, BOB.userId)

    expect(await readPersistentSessions(vault)).toEqual({
      accounts: [SESSION, BOB, otherOfSameServer],
      active: BOB.userId
    })
  })

  it('forgets one account, the others stay, and the first takes the screen', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)
    await storePersistentSession(vault, BOB)
    await saveActiveSession(vault, BOB.userId)
    await forgetPersistentSession(vault, BOB.userId)

    expect(await readPersistentSessions(vault)).toEqual({
      accounts: [SESSION],
      active: SESSION.userId
    })
  })

  it('keeps apart the accounts of two people who share the browser', async () => {
    const vault = makeVault()
    const ofAlice = scopedSessionVault(vault, 'tenant/alice')
    const ofBob = scopedSessionVault(vault, 'other-tenant/bob')
    await storePersistentSession(ofAlice, SESSION)
    await storePersistentSession(ofBob, BOB)

    expect((await readPersistentSessions(ofAlice)).accounts).toEqual([SESSION])
    await forgetPersistentSession(ofAlice, SESSION.userId)
    expect(await readPersistentSessions(ofAlice)).toEqual({
      accounts: [],
      active: null
    })
    expect(await readPersistentSessions(ofBob)).toEqual({
      accounts: [BOB],
      active: BOB.userId
    })
  })

  it('takes in the session kept per homeserver before multi-account', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)
    vault.items.set(
      `session:${SESSION.homeserverUrl}`,
      vault.items.get(`session:${SESSION.userId}`)
    )
    vault.items.delete(`session:${SESSION.userId}`)
    vault.items.delete('accounts')

    expect(await readPersistentSessions(vault, SESSION.homeserverUrl)).toEqual({
      accounts: [SESSION],
      active: SESSION.userId
    })
    expect(vault.items.has(`session:${SESSION.homeserverUrl}`)).toBe(false)
  })

  it('is sealed: the token is nowhere in clear, the key cannot leave', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)
    const sealed = vault.items.get(`session:${SESSION.userId}`) as {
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
    expect((await readPersistentSessions(vault)).accounts).toEqual([])
  })

  it('is unreadable under another key', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, SESSION)
    const other = makeVault()
    await storePersistentSession(other, SESSION)
    vault.items.set('key', other.items.get('key'))

    expect((await readPersistentSessions(vault)).accounts).toEqual([])
  })

  describe('the key of the crypto store', () => {
    it('is made once, comes back the same, and is sealed in the vault', async () => {
      const vault = makeVault()
      expect(await readStoreKey(vault, SESSION)).toBe(null)

      const made = await createStoreKey(vault, SESSION)
      const read = await readStoreKey(vault, SESSION)

      expect(made).toHaveLength(32)
      expect(read).toEqual(made)
      const sealed = vault.items.get(
        `store-key:${SESSION.homeserverUrl}:${SESSION.userId}:DEV`
      ) as { data: ArrayBuffer }
      expect(Buffer.from(sealed.data).includes(Buffer.from(made ?? []))).toBe(
        false
      )
    })

    it('does not open under another device: the device is authenticated', async () => {
      const vault = makeVault()
      await createStoreKey(vault, SESSION)
      const other = { ...SESSION, deviceId: 'OTHER' }
      vault.items.set(
        `store-key:${SESSION.homeserverUrl}:${SESSION.userId}:OTHER`,
        vault.items.get(
          `store-key:${SESSION.homeserverUrl}:${SESSION.userId}:DEV`
        )
      )

      await expect(readStoreKey(vault, other)).rejects.toThrow(
        'store_key_unreadable'
      )
    })

    it('throws when it cannot be opened, never answering as if there were none', async () => {
      const vault = makeVault()
      await createStoreKey(vault, SESSION)
      vault.items.delete('key')

      await expect(readStoreKey(vault, SESSION)).rejects.toThrow(
        'store_key_unreadable'
      )
    })

    it('is null when the browser refuses the storage, and gone once forgotten', async () => {
      const refusing = makeVault()
      refusing.set = () => Promise.reject(new Error('denied'))
      expect(await createStoreKey(refusing, SESSION)).toBe(null)

      const vault = makeVault()
      await createStoreKey(vault, SESSION)
      await forgetStoreKey(vault, SESSION)
      expect(await readStoreKey(vault, SESSION)).toBe(null)
    })
  })
})
