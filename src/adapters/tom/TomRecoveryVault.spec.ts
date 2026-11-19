import { answer } from '@/test/http'

import { TomRecoveryVault } from './TomRecoveryVault'

describe('TomRecoveryVault, the key kept by ToM', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const vault = new TomRecoveryVault('https://tom', () => 'Bearer t')

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('gives the key ToM keeps', async () => {
    fetchMock.mockResolvedValue(answer(200, { words: 'EsTc abcd' }))

    expect(await vault.fetchRecoveryKey()).toBe('EsTc abcd')
  })

  it('has no key when ToM has none (404)', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: 'no recovery sentence' }))

    expect(await vault.fetchRecoveryKey()).toBeNull()
  })

  it.each([[''], ['   '], ['\n']])(
    'has no key when ToM answers 200 with the words %j',
    async words => {
      fetchMock.mockResolvedValue(answer(200, { words }))

      expect(await vault.fetchRecoveryKey()).toBeNull()
    }
  )
})
