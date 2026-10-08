import { answer } from '@/test/http'

import { TomContactsVisibility } from './TomContactsVisibility'

describe('TomContactsVisibility', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const store = new TomContactsVisibility(
    'https://tom',
    '@alice:a.org',
    () => 'Bearer t'
  )

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('reads who sees the e-mail and phone', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { visibility: 'contacts', visible_fields: ['email'] })
    )

    expect(await store.fetch()).toBe('contacts')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://tom/_twake/v1/user_info/%40alice%3Aa.org/visibility',
      expect.anything()
    )
  })

  it('knows nothing when ToM does not answer or answers an unknown value', async () => {
    fetchMock.mockResolvedValueOnce(answer(404))
    expect(await store.fetch()).toBeNull()
    fetchMock.mockResolvedValueOnce(answer(200, { visibility: 'friends' }))
    expect(await store.fetch()).toBeNull()
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await store.fetch()).toBeNull()
  })

  it('saves the choice for the e-mail and the phone together', async () => {
    fetchMock.mockResolvedValue(answer(200, {}))

    expect(await store.save('private')).toEqual({ ok: true })
    const [, init] = fetchMock.mock.calls[0] as [
      string,
      { body: string; method: string }
    ]
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      matrix_id: '@alice:a.org',
      visibility: 'private',
      visible_fields: ['email', 'phone']
    })
  })

  it('tells when the choice was not saved', async () => {
    fetchMock.mockResolvedValueOnce(answer(500))
    expect(await store.save('public')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await store.save('public')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
