// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const HOMESERVER = 'http://127.0.0.1:8008'

async function signIn(
  user: string
): Promise<{ presence: MatrixPresence; token: string }> {
  const login = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: 'password'
  })
  const client = createClient({
    baseUrl: HOMESERVER,
    accessToken: login.access_token,
    userId: login.user_id
  })
  return { presence: new MatrixPresence(client), token: login.access_token }
}

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

describe('MatrixPresence on a real Synapse', () => {
  it('keeps bob told of the status of alice, live, until she clears it', async () => {
    const alice = await signIn('alice')
    const bob = await signIn('bob')
    const status = `In a meeting ${String(Date.now())}`
    const heard: (string | null)[] = []
    const stop = bob.presence.subscribe((userId, text) => {
      if (userId === '@alice:localhost') heard.push(text)
    })
    // Alice is on the screen of bob: her status is read again from now on
    const unfocus = bob.presence.subscribeFocus()
    const unshow = bob.presence.subscribeShown('@alice:localhost')
    await bob.presence.fetchStatus('@alice:localhost')

    try {
      // Synapse limits presence updates per user unless the stack lifts it
      await pause(12_000)
      expect(await alice.presence.saveStatus(status)).toEqual({ ok: true })
      await waitFor(() => heard.at(-1) === status)
      expect(await bob.presence.fetchStatus('@alice:localhost')).toBe(status)

      await pause(12_000)
      expect(await alice.presence.saveStatus(null)).toEqual({ ok: true })
      await waitFor(() => heard.at(-1) === null)
      expect(await bob.presence.fetchStatus('@alice:localhost')).toBeNull()
    } finally {
      unshow()
      unfocus()
      stop()
    }
    // Two waits of the rate limit, two of the reading again
  }, 90_000)
})

async function waitFor(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 80 && !condition(); attempt += 1) {
    await pause(500)
  }
  expect(condition()).toBe(true)
}
