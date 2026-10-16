import { newSsoState, takeSsoState } from './ssoState'

const storage = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => {
  const items = new Map<string, string>()
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: key => void items.delete(key)
  }
}

describe('SSO state', () => {
  it('differs on each call', () => {
    const s = storage()
    expect(newSsoState(s)).not.toBe(newSsoState(s))
  })

  it('is accepted once', () => {
    const s = storage()
    const state = newSsoState(s)
    expect(takeSsoState(s, state)).toBe(true)
    expect(takeSsoState(s, state)).toBe(false)
  })

  it('refuses a missing or foreign state, and spends the stored one', () => {
    const s = storage()
    const state = newSsoState(s)
    expect(takeSsoState(s, null)).toBe(false)
    expect(takeSsoState(s, state)).toBe(false)
    newSsoState(s)
    expect(takeSsoState(s, 'other')).toBe(false)
  })

  it('refuses when nothing was stored', () => {
    expect(takeSsoState(storage(), 'x')).toBe(false)
  })
})
