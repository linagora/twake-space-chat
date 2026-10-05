import { readConfig } from './config'

describe('readConfig', () => {
  it('keeps an http(s) link to Twake Space, and drops anything else', () => {
    const read = (url?: string): string | null =>
      readConfig({ TWAKE_SPACE_URL: url } as Window).twakeSpaceUrl

    expect(read('https://space.twake.app/chat')).toBe(
      'https://space.twake.app/chat'
    )
    expect(read('javascript:alert(1)')).toBe(null)
    expect(read(undefined)).toBe(null)
  })
})
