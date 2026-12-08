import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { answer } from '@/test/http'

import { planAllowsScribe } from './scribeOffered'

describe('planAllowsScribe', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const openId = new OpenIdFetch(() =>
    Promise.resolve({
      access_token: 'openid',
      expires_in: 3600,
      matrix_server_name: 'localhost'
    })
  )
  const shown = {
    workplace: {} as WorkplaceStack,
    config: { isScribeEnabled: true },
    services: { sideServiceUrl: 'https://side', scribePlans: true }
  }

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('asks the side service when the Scribe would show', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { scribe: false }))

    expect(await planAllowsScribe(shown, openId)).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://side/features',
      expect.anything()
    )
  })

  it('asks nothing when the Scribe would not show anyway', async () => {
    expect(await planAllowsScribe({ ...shown, workplace: null }, openId)).toBe(
      true
    )
    expect(
      await planAllowsScribe(
        { ...shown, config: { isScribeEnabled: false } },
        openId
      )
    ).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('leaves SCRIBE_ENABLED alone without a side service', async () => {
    expect(
      await planAllowsScribe(
        { ...shown, services: { sideServiceUrl: null, scribePlans: true } },
        openId
      )
    ).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('leaves SCRIBE_ENABLED alone unless the well-known says scribe_plans', async () => {
    expect(
      await planAllowsScribe(
        {
          ...shown,
          services: { sideServiceUrl: 'https://side', scribePlans: false }
        },
        openId
      )
    ).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
