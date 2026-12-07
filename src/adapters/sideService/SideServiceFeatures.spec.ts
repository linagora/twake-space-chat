import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { answer } from '@/test/http'

import { SideServiceFeatures } from './SideServiceFeatures'

describe('SideServiceFeatures', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const features = new SideServiceFeatures(
    'https://side',
    new OpenIdFetch(() =>
      Promise.resolve({
        access_token: 'openid',
        expires_in: 3600,
        matrix_server_name: 'localhost'
      })
    )
  )

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('reads whether the plan of the user offers the Scribe', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { scribe: true }))
    expect(await features.isScribeOffered()).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://side/features',
      expect.anything()
    )

    fetchMock.mockResolvedValueOnce(answer(200, { scribe: false }))
    expect(await features.isScribeOffered()).toBe(false)
  })

  it('offers the Scribe when the side service has no such route', async () => {
    fetchMock.mockResolvedValueOnce(answer(404))
    expect(await features.isScribeOffered()).toBe(true)
  })

  it('keeps the Scribe off on an error, or on an answer it cannot read', async () => {
    fetchMock.mockResolvedValueOnce(answer(502))
    expect(await features.isScribeOffered()).toBe(false)
    fetchMock.mockResolvedValueOnce(answer(200, { scribe: 'yes' }))
    expect(await features.isScribeOffered()).toBe(false)
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await features.isScribeOffered()).toBe(false)
  })

  it('keeps the Scribe off when no OpenID token comes in time', async () => {
    const stuck = new SideServiceFeatures(
      'https://side',
      new OpenIdFetch(() => new Promise(() => undefined)),
      10
    )

    expect(await stuck.isScribeOffered()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
