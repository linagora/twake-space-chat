import '../../public/media-auth.js'

import { thumbnailStoreName } from './thumbnailCache'

const worker = globalThis as typeof globalThis & {
  thumbnailStoreName: (userId: unknown) => string | null
  applyMediaTokenMessage: (
    tokens: Map<string, string>,
    data: unknown,
    accounts: Map<string, string>
  ) => void
}

describe('the thumbnail store of an account', () => {
  it('is the one the worker opens, and differs per account', () => {
    expect(thumbnailStoreName('@a:hs')).toBe(worker.thumbnailStoreName('@a:hs'))
    expect(thumbnailStoreName('@a:hs')).not.toBe(thumbnailStoreName('@b:hs'))
  })

  it('does not exist without a known account: nothing is cached', () => {
    expect(worker.thumbnailStoreName(undefined)).toBeNull()
    expect(worker.thumbnailStoreName('')).toBeNull()
  })

  it('follows the account whose token the worker holds', () => {
    const tokens = new Map<string, string>()
    const accounts = new Map<string, string>()
    const give = (userId?: string, token: string | null = 't'): void => {
      worker.applyMediaTokenMessage(
        tokens,
        { type: 'twake-chat.media-token', origin: 'https://hs', token, userId },
        accounts
      )
    }
    give('@a:hs')
    expect(accounts.get('https://hs')).toBe('@a:hs')
    give('@b:hs')
    expect(accounts.get('https://hs')).toBe('@b:hs')
    give(undefined)
    expect(accounts.has('https://hs')).toBe(false)
    give('@a:hs')
    give('@a:hs', null)
    expect(accounts.has('https://hs')).toBe(false)
  })
})
