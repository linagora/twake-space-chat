/** @jest-environment jsdom */
import { renderHook } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ReadyAccount } from '@/app/session'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { useSuperviseBot } from './useSuperviseBot'

const CREDENTIALS = {
  homeserverUrl: 'https://matrix.test',
  userId: '@bot.alice.hermes:test',
  deviceId: 'SUPERVISION',
  accessToken: 'syt_supervision'
}

const steps: string[] = []
const added: unknown[] = []
let mockAdd: () => Promise<ReadyAccount>
let mockKnown: ReadyAccount[] = []

jest.mock('@/app/session', () => ({
  useSession: () => ({
    addSupervisedAccount: (credentials: unknown) => {
      steps.push('add')
      added.push(credentials)
      return mockAdd()
    },
    state: { status: 'ready', accounts: mockKnown, activeUserId: '@a:test' }
  })
}))

type Status = 'set_up' | 'verified_from_vault' | 'needs_key'

const makeApp = (
  botAccounts?: InMemoryBotAccounts
): ReturnType<typeof createChatApp> =>
  createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    botAccounts
  })

const accountWith = (status: Status): ReadyAccount => {
  const app = makeApp()
  app.encryption.unlockDevice = () => {
    steps.push('unlock')
    return Promise.resolve({ status })
  }
  return {
    app,
    userId: CREDENTIALS.userId,
    homeserverUrl: CREDENTIALS.homeserverUrl,
    accountKey: CREDENTIALS.userId,
    platform: null,
    isSupervised: true
  }
}

beforeEach(() => {
  steps.length = 0
  added.length = 0
  mockKnown = []
})

const supervise = (
  botAccounts?: InMemoryBotAccounts
): ReturnType<typeof useSuperviseBot> =>
  renderHook(() => useSuperviseBot(), {
    wrapper: ({ children }) => (
      <ChatAppProvider
        value={{
          app: makeApp(botAccounts),
          accountKey: '@alice:test',
          userId: '@alice:test'
        }}
      >
        {children}
      </ChatAppProvider>
    )
  }).result.current

const BOT = { userId: CREDENTIALS.userId, name: 'Hermes' }
const BY_ID = {
  userId: CREDENTIALS.userId,
  homeserverUrl: CREDENTIALS.homeserverUrl
}

describe('useSuperviseBot', () => {
  it('adds the account, then unlocks that account, and answers ok', async () => {
    mockAdd = () => Promise.resolve(accountWith('set_up'))

    expect(await supervise()(CREDENTIALS)).toEqual({ ok: true })
    expect(steps).toEqual(['add', 'unlock'])
  })

  it('says why the account was not added, and unlocks nothing', async () => {
    mockAdd = () => Promise.reject(new Error('too_many_accounts'))

    expect(await supervise()(CREDENTIALS)).toEqual({
      ok: false,
      error: 'too_many_accounts'
    })
    expect(steps).toEqual(['add'])
  })

  it('goes on to unlock a bot added before, found among the accounts', async () => {
    mockAdd = () => Promise.reject(new Error('account_already_added'))
    mockKnown = [accountWith('verified_from_vault')]

    expect(await supervise()(CREDENTIALS)).toEqual({ ok: true })
    expect(steps).toEqual(['add', 'unlock'])
  })

  it('is not ready when the identity could not be set up', async () => {
    mockAdd = () => Promise.resolve(accountWith('needs_key'))

    expect(await supervise()(CREDENTIALS)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('is not ready when the account has no way to unlock', async () => {
    mockAdd = () => Promise.reject(new Error('account_already_added'))

    expect(await supervise()(CREDENTIALS)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('supervises a bot of another browser from the credentials the side service gives, unlocks it, and answers ok', async () => {
    mockAdd = () => Promise.resolve(accountWith('verified_from_vault'))

    expect(
      await supervise(
        new InMemoryBotAccounts({ bots: [BOT], owner: 'alice', server: 'test' })
      )(BY_ID)
    ).toEqual({ ok: true })
    expect(steps).toEqual(['add', 'unlock'])
    const [credentials] = added as Record<string, string>[]
    expect(added).toHaveLength(1)
    expect(credentials).toMatchObject(BY_ID)
    expect(credentials?.accessToken).toBeTruthy()
    expect(credentials?.deviceId).toMatch(/^SUPERVISION_/)
  })

  it('answers identity_failed, not not_supervised_here, when the side service refuses, and adds nothing', async () => {
    mockAdd = () => Promise.reject(new Error('never called'))
    const port = new InMemoryBotAccounts({ bots: [BOT], server: 'test' })
    port.failNext('request_failed')

    expect(await supervise(port)(BY_ID)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
    expect(steps).toEqual([])
  })

  it('unlocks a bot of this browser asked by its id alone', async () => {
    mockAdd = () => Promise.reject(new Error('no credentials'))
    mockKnown = [accountWith('set_up')]

    expect(
      await supervise()({
        userId: CREDENTIALS.userId,
        homeserverUrl: CREDENTIALS.homeserverUrl
      })
    ).toEqual({
      ok: true
    })
    expect(steps).toEqual(['unlock'])
  })
})
