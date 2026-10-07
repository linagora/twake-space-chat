import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const limited = (): MatrixError =>
  new MatrixError({ errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 1 }, 429)

/** A client whose setPresence fails `failures` times with a 429, then works. */
function fakeClient(failures: number): {
  presence: MatrixPresence
  calls: () => number
} {
  let calls = 0
  // eslint-disable-next-line no-restricted-syntax -- a stub of the one call used
  const client = {
    setPresence: () => {
      calls += 1
      return calls <= failures ? Promise.reject(limited()) : Promise.resolve()
    }
  } as unknown as MatrixClient
  return { presence: new MatrixPresence(client), calls: () => calls }
}

describe('MatrixPresence.saveStatus', () => {
  it('waits and retries once on M_LIMIT_EXCEEDED', async () => {
    const { presence, calls } = fakeClient(1)
    expect(await presence.saveStatus('Away')).toEqual({ ok: true })
    expect(calls()).toBe(2)
  })

  it('fails when the second try is limited too', async () => {
    const { presence, calls } = fakeClient(2)
    expect((await presence.saveStatus('Away')).ok).toBe(false)
    expect(calls()).toBe(2)
  })
})
