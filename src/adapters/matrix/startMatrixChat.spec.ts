import { type MatrixCredentials } from './matrixLogin'
import { cryptoDatabasePrefix } from './startMatrixChat'

const makeCredentials = (
  userId: string,
  deviceId: string
): MatrixCredentials => ({
  homeserverUrl: 'https://matrix.linagora.com',
  userId,
  deviceId,
  accessToken: 'secret'
})

describe('cryptoDatabasePrefix', () => {
  it('gives each account and device its own store, without the token', () => {
    const alice = cryptoDatabasePrefix(makeCredentials('@alice:t', 'A'))
    const bob = cryptoDatabasePrefix(makeCredentials('@bob:t', 'A'))
    const aliceOther = cryptoDatabasePrefix(makeCredentials('@alice:t', 'B'))

    expect(new Set([alice, bob, aliceOther]).size).toBe(3)
    expect(alice).not.toContain('secret')
  })
})
