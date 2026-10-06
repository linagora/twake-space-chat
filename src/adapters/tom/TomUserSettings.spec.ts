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

  it('reads the theme of the user from their user info', async () => {
    fetchMock.mockResolvedValue(answer(200, { uid: 'alice', theme: 'dark' }))

    expect(await settings.fetchTheme()).toBe('dark')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://tom/_twake/v1/user_info/%40alice%3Aa.org',
      expect.anything()
    )
  })

  it('gives no theme when there is none, or an unknown one', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { uid: 'alice' }))
    expect(await settings.fetchTheme()).toBe(null)
    fetchMock.mockResolvedValueOnce(answer(200, { theme: 'pink' }))
    expect(await settings.fetchTheme()).toBe(null)
  })

  it('fails when ToM does not answer, so an outage is not « no theme »', async () => {
    fetchMock.mockResolvedValueOnce(answer(500))
    await expect(settings.fetchTheme()).rejects.toThrow()
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    await expect(settings.fetchTheme()).rejects.toThrow()
  })
})
