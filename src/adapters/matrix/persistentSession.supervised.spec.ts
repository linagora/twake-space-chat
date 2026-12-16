import { type MatrixCredentials } from './matrixLogin'
import {
  forgetPersistentSession,
  readPersistentSessions,
  storePersistentSession,
  type SessionVault
} from './persistentSession'

// D946: a bot account added for its owner stays « supervised » (read only,
// no receipt, no typing, no push) after a reload: the mark is kept with its
// session, never inferred again from the user id.
const makeVault = (): SessionVault => {
  const items = new Map<string, unknown>()
  return {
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

const PERSON: MatrixCredentials = {
  homeserverUrl: 'https://matrix.linagora.com',
  userId: '@alice:linagora.com',
  deviceId: 'ALICE',
  accessToken: 'syt_alice'
}
const BOT: MatrixCredentials = {
  homeserverUrl: 'https://matrix.linagora.com',
  userId: '@bot.alice.hermes:linagora.com',
  deviceId: 'SUPERVISION',
  accessToken: 'syt_bot',
  isSupervised: true
}

describe('the persistent session of a supervised bot account', () => {
  it('comes back supervised once the tabs closed', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, BOT)

    const { accounts } = await readPersistentSessions(vault)

    expect(accounts).toEqual([BOT])
    expect(accounts[0]?.isSupervised).toBe(true)
  })

  it('keeps a person next to it as a person', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, PERSON)
    await storePersistentSession(vault, BOT)

    const { accounts } = await readPersistentSessions(vault)

    expect(accounts.map(a => [a.userId, a.isSupervised === true])).toEqual([
      [PERSON.userId, false],
      [BOT.userId, true]
    ])
  })

  it('is forgotten with its session, so that a new account of that id is not supervised by memory', async () => {
    const vault = makeVault()
    await storePersistentSession(vault, BOT)
    await forgetPersistentSession(vault, BOT.userId)
    await storePersistentSession(vault, { ...BOT, isSupervised: false })

    const { accounts } = await readPersistentSessions(vault)

    expect(accounts[0]?.isSupervised).toBe(false)
  })
})
