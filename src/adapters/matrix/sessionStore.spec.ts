import { isSessionValid, readRetryAfterSeconds } from './sessionStore'

describe('readRetryAfterSeconds', () => {
  it('reads the delay of a 429, and nothing for other errors', () => {
    expect(
      readRetryAfterSeconds({ httpStatus: 429, data: { retry_after_ms: 4200 } })
    ).toBe(5)
    expect(readRetryAfterSeconds({ httpStatus: 429, data: {} })).toBe(60)
    expect(readRetryAfterSeconds({ httpStatus: 403 })).toBe(null)
    expect(readRetryAfterSeconds(new Error('x'))).toBe(null)
  })
})

const credentials = {
  homeserverUrl: 'https://hs.test',
  userId: '@a:hs.test',
  accessToken: 't',
  deviceId: 'D'
}

function answer(status: number): void {
  jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response('{}', { status }))
}

describe('isSessionValid', () => {
  it('accepts a token the server knows', async () => {
    answer(200)
    expect(await isSessionValid(credentials)).toBe(true)
  })

  it('refuses a token the server does not know (401)', async () => {
    answer(401)
    expect(await isSessionValid(credentials)).toBe(false)
  })

  it.each([429, 502, 503])('keeps the session on a %i', async status => {
    answer(status)
    expect(await isSessionValid(credentials)).toBe(true)
  })

  it('keeps the session when the network is down', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'))
    expect(await isSessionValid(credentials)).toBe(true)
  })
})
