import { MatrixClient, MatrixHttpApi } from 'matrix-js-sdk'

import { type PublishedKeys } from './earlyAnswers'
import { type MatrixCredentials } from './matrixLogin'
import { DEVICE_KEYS_DIVERGED, startMatrixChat } from './startMatrixChat'

const ACCOUNT: MatrixCredentials = {
  homeserverUrl: 'https://hs.test',
  userId: '@a:hs.test',
  deviceId: 'D',
  accessToken: 'token'
}
const published = (ed25519: string): PublishedKeys => ({
  device_keys: { [ACCOUNT.userId]: { D: { keys: { 'ed25519:D': ed25519 } } } }
})

let early: PublishedKeys | null = null
jest.mock('./earlyAnswers', () => ({
  fetchWithEarlyAnswers: () => fetch,
  takeOwnKeys: () => Promise.resolve(early)
}))
jest.mock('./MatrixChatRepository', () => ({
  MatrixChatRepository: class {
    watchResponses = (): void => undefined
  }
}))

const query = jest.fn<Promise<PublishedKeys>, unknown[]>()
let startClient: jest.SpyInstance

beforeEach(() => {
  early = null
  query.mockReset()
  const proto = MatrixClient.prototype
  jest.spyOn(proto, 'initRustCrypto').mockResolvedValue(undefined)
  startClient = jest.spyOn(proto, 'startClient').mockResolvedValue(undefined)
  jest.spyOn(proto, 'stopClient').mockImplementation(() => undefined)
  jest.spyOn(proto, 'getCrypto').mockReturnValue({
    getOwnDeviceKeys: () => Promise.resolve({ ed25519: 'mine' })
  } as never)
  jest
    .spyOn(MatrixHttpApi.prototype, 'authedRequest')
    .mockImplementation(query as never)
})
afterEach(() => {
  jest.restoreAllMocks()
})

const start = (): Promise<unknown> =>
  startMatrixChat(ACCOUNT, { useIndexedDB: false })

describe('the check of the keys the server knows for the device', () => {
  it('starts on an early answer that names the keys of the store', async () => {
    early = published('mine')

    await start()

    expect(query).not.toHaveBeenCalled()
    expect(startClient).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['no early answer', null],
    ['an early answer with other keys', published('other')],
    ['an early answer without the device', {}]
  ])(
    'asks the server and never syncs a diverged device: %s',
    async (_, seen) => {
      early = seen
      query.mockResolvedValue(published('other'))

      await expect(start()).rejects.toThrow(DEVICE_KEYS_DIVERGED)

      expect(query).toHaveBeenCalledTimes(1)
      expect(startClient).not.toHaveBeenCalled()
    }
  )

  it('believes the server over an early answer with other keys', async () => {
    early = published('other')
    query.mockResolvedValue(published('mine'))

    await start()

    expect(startClient).toHaveBeenCalledTimes(1)
  })
})
