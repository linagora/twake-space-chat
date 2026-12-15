/** @jest-environment jsdom */
import { renderHook } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ReadyAccount } from '@/app/session'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { useSuperviseBot } from './useSuperviseBot'

// D943: Settings › Bots hands the SUPERVISION credentials of a new bot to this
// hook. It adds the account to the session, then sets the encryption of that
// account up with its own `unlockDevice`, and answers the result.
const CREDENTIALS = {
  homeserverUrl: 'https://matrix.test',
  userId: '@bot.alice.hermes:test',
  deviceId: 'SUPERVISION',
  accessToken: 'syt_supervision'
}

const steps: string[] = []
let mockAdd: () => Promise<ReadyAccount>
let mockKnown: ReadyAccount[] = []

jest.mock('@/app/session', () => ({
  useSession: () => ({
    addSupervisedAccount: () => {
      steps.push('add')
      return mockAdd()
    },
    state: { status: 'ready', accounts: mockKnown, activeUserId: '@a:test' }
  })
}))

type Status = 'set_up' | 'verified_from_vault' | 'needs_key'

const accountWith = (status: Status): ReadyAccount => {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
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
  mockKnown = []
})

const supervise = (): ReturnType<typeof useSuperviseBot> =>
  renderHook(() => useSuperviseBot()).result.current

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

  it('answers not_supervised_here for a bot with no credentials that this browser does not hold, and unlocks nothing', async () => {
    mockAdd = () => Promise.reject(new Error('no credentials'))

    expect(
      await supervise()({
        userId: CREDENTIALS.userId,
        homeserverUrl: CREDENTIALS.homeserverUrl
      })
    ).toEqual({
      ok: false,
      error: 'not_supervised_here'
    })
    expect(steps).not.toContain('unlock')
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
