import { retryAfterMs } from './http'

describe('retryAfterMs', () => {
  it('reads seconds as milliseconds', () => {
    expect(retryAfterMs('4')).toBe(4000)
    expect(retryAfterMs(' 0 ')).toBe(0)
  })

  it('is null without a usable header', () => {
    expect(retryAfterMs(null)).toBe(null)
    expect(retryAfterMs('')).toBe(null)
    expect(retryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT')).toBe(null)
    expect(retryAfterMs('-3')).toBe(null)
  })
})
