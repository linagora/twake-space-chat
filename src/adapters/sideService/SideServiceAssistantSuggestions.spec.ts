import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { answer } from '@/test/http'

import { SideServiceAssistantSuggestions } from './SideServiceAssistantSuggestions'

describe('SideServiceAssistantSuggestions', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const store = new SideServiceAssistantSuggestions(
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

  it('reads whether the assistant makes suggestions', async () => {
    fetchMock.mockResolvedValue(answer(200, { enabled: false }))

    expect(await store.fetch()).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://side/assistants/me/suggestions',
      expect.anything()
    )
  })

  it('knows nothing on an error, or on an answer it cannot read', async () => {
    fetchMock.mockResolvedValueOnce(answer(404))
    expect(await store.fetch()).toBeNull()
    fetchMock.mockResolvedValueOnce(answer(200, { enabled: 'no' }))
    expect(await store.fetch()).toBeNull()
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await store.fetch()).toBeNull()
  })

  it('turns the suggestions, and tells when it failed', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { enabled: false }))
    expect(await store.save(false)).toEqual({ ok: true })
    const [, init] = fetchMock.mock.calls[0] as [
      string,
      { body: string; method: string }
    ]
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({ enabled: false })

    fetchMock.mockResolvedValueOnce(answer(502))
    expect(await store.save(true)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
