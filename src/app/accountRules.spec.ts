import { ownsWorkplaceBy, pickEmbeddedAccount } from './accountRules'

const HS = 'https://hs.test'
const a = { userId: '@a:hs.test', homeserverUrl: HS }
const b = { userId: '@b:hs.test', homeserverUrl: HS }
const other = { userId: '@c:other.test', homeserverUrl: 'https://other.test' }

describe('pickEmbeddedAccount', () => {
  it('prefers the active account of the configured homeserver', () => {
    expect(pickEmbeddedAccount([a, b], b.userId, HS)).toEqual([b])
  })

  it('takes the first of the server when the active one is of another', () => {
    expect(pickEmbeddedAccount([other, a, b], other.userId, HS)).toEqual([a])
    expect(pickEmbeddedAccount([a, b], null, HS)).toEqual([a])
  })

  it('takes none without an account of the server', () => {
    expect(pickEmbeddedAccount([other], other.userId, HS)).toEqual([])
  })
})

describe('ownsWorkplaceBy', () => {
  const alone = { before: 0, anywhere: 0 }
  const two = { before: 1, anywhere: 1 }

  it('owns it when the SSO names the localpart', () => {
    expect(ownsWorkplaceBy(['alice'], 'alice', two)).toBe(true)
  })

  it('refuses another name when other accounts of the server exist', () => {
    expect(ownsWorkplaceBy(['alice'], 'bob', two)).toBe(false)
  })

  it('owns it with names that differ when it is the only account', () => {
    expect(ownsWorkplaceBy(['uuid-1234'], 'alice', alone)).toBe(true)
  })

  it('gives it to the first account while signed out at the SSO', () => {
    expect(ownsWorkplaceBy([], 'alice', alone)).toBe(true)
    expect(ownsWorkplaceBy([], 'bob', { before: 1, anywhere: 1 })).toBe(false)
  })
})
