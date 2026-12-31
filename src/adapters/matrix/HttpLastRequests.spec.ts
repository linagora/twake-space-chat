import { HttpLastRequests } from './HttpLastRequests'

const realFetch = globalThis.fetch
const fetchMock = jest.fn()

function makeRequests(): HttpLastRequests {
  return new HttpLastRequests({
    homeserverUrl: 'https://matrix.acme.test/',
    accessToken: 'secret'
  })
}

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true })
  globalThis.fetch = fetchMock
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('what a page that closes asks the homeserver', () => {
  it('deletes a message, and the request outlives the page', async () => {
    expect(await makeRequests().saveRedaction('!a:acme.test', '$m/1')).toEqual({
      ok: true
    })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(
      /^https:\/\/matrix\.acme\.test\/_matrix\/client\/v3\/rooms\/!a%3Aacme\.test\/redact\/%24m%2F1\/[\w-]+$/
    )
    expect(init).toMatchObject({
      method: 'PUT',
      headers: { authorization: 'Bearer secret' },
      body: '{}',
      keepalive: true
    })
  })

  it('never sends two deletions as one', async () => {
    const requests = makeRequests()
    await requests.saveRedaction('!a', '$m')
    await requests.saveRedaction('!a', '$m')

    const [first, second] = fetchMock.mock.calls.map(([url]) => String(url))
    expect(first).not.toBe(second)
  })

  it('leaves a room, and the request outlives the page', async () => {
    expect(await makeRequests().saveLeave('!a:acme.test')).toEqual({ ok: true })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://matrix.acme.test/_matrix/client/v3/rooms/!a%3Aacme.test/leave',
      expect.objectContaining({ method: 'POST', body: '{}', keepalive: true })
    )
  })

  it.each([
    ['refuses', () => Promise.resolve({ ok: false })],
    ['does not answer', () => Promise.reject(new TypeError('Failed to fetch'))]
  ])('says so when the homeserver %s', async (_, answer) => {
    fetchMock.mockImplementation(answer)

    expect(await makeRequests().saveLeave('!a')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
