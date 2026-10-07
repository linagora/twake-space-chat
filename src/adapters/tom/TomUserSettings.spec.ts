import { TomUserSettings } from './TomUserSettings'

function answer(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), { status })
}

describe('TomUserSettings', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const settings = new TomUserSettings(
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

  it('reads the theme and language of the user from their user info', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { uid: 'alice', theme: 'dark', language: 'fr' })
    )

    expect(await settings.fetchSettings()).toEqual({
      theme: 'dark',
      language: 'fr'
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://tom/_twake/v1/user_info/%40alice%3Aa.org',
      expect.anything()
    )
  })

  it('gives no theme or language when there is none, or an unknown one', async () => {
    const nothing = { theme: null, language: null }
    fetchMock.mockResolvedValueOnce(answer(200, { uid: 'alice' }))
    expect(await settings.fetchSettings()).toEqual(nothing)
    fetchMock.mockResolvedValueOnce(answer(200, { theme: 'pink', language: 3 }))
    expect(await settings.fetchSettings()).toEqual(nothing)
  })

  it('fails when ToM does not answer, so an outage is not « no theme »', async () => {
    fetchMock.mockResolvedValueOnce(answer(500))
    await expect(settings.fetchSettings()).rejects.toThrow()
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    await expect(settings.fetchSettings()).rejects.toThrow()
  })
})
