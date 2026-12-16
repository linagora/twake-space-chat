import { lazyBotAccounts } from './lazyBotAccounts'

// D943: the adapter is fetched as a chunk at the first call. A chunk that
// failed to load (offline, a deploy in between) must not be remembered as
// failed: the next call loads it again.
let mockLoads = 0
let mockFailures = 0
jest.mock('./SideServiceBotAccounts', () => {
  mockLoads += 1
  if (mockFailures > 0) {
    mockFailures -= 1
    throw new Error('Loading chunk failed')
  }
  return {
    SideServiceBotAccounts: class {
      fetchBots(): Promise<unknown> {
        return Promise.resolve({ ok: true, bots: [] })
      }
    }
  }
})

beforeEach(() => {
  jest.resetModules()
  mockLoads = 0
  mockFailures = 0
})

describe('lazyBotAccounts', () => {
  it('loads the adapter again on the call after a failed load, and works', async () => {
    mockFailures = 1
    const bots = lazyBotAccounts('https://side', () => Promise.resolve('x'))

    await expect(bots.fetchBots()).rejects.toThrow('Loading chunk failed')

    expect(await bots.fetchBots()).toEqual({ ok: true, bots: [] })
  })

  it('loads the adapter once for several calls that succeed', async () => {
    const bots = lazyBotAccounts('https://side', () => Promise.resolve('x'))

    await bots.fetchBots()
    await bots.fetchBots()

    expect(mockLoads).toBe(1)
  })
})
