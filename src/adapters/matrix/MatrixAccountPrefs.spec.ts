import type { MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs, readIgnoredUsers } from './MatrixAccountPrefs'

const setIgnoredUsers = jest.fn().mockResolvedValue(undefined)

const clientWith = (ignored: unknown): MatrixClient =>
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  ({
    getAccountData: () => ({ getContent: () => ({ ignored_users: ignored }) }),
    setIgnoredUsers
  }) as unknown as MatrixClient

describe('the ignored users', () => {
  it('keeps the Matrix ids that are keys of an object', () => {
    expect(
      readIgnoredUsers(clientWith({ '@bob:localhost': {}, junk: {} }))
    ).toEqual(['@bob:localhost'])
  })

  it('reads a malformed list (a string, an array) as empty', () => {
    expect(readIgnoredUsers(clientWith('@bob:localhost'))).toEqual([])
    expect(readIgnoredUsers(clientWith(['@bob:localhost']))).toEqual([])
  })

  it('never writes the indexes of a malformed list back', async () => {
    const client = clientWith('@bob:localhost')
    const prefs = new MatrixAccountPrefs(client, () => undefined)
    expect(prefs.isIgnored('@bob:localhost')).toBe(false)
    await prefs.saveIgnoredUser('@carl:localhost', false)
    expect(setIgnoredUsers).toHaveBeenCalledWith([])
  })
})
