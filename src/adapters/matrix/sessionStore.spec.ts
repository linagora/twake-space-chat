import { readRetryAfterSeconds } from './sessionStore'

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
