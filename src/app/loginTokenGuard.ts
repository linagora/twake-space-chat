import { sameHomeserver } from '@/adapters/matrix/discoverHomeserver'

/**
 * Refuses a login token that belongs to an account already in this browser
 * (issue #1447).
 *
 * The popup of a new account went to the server being added, which may
 * have sent it on to the SSO of another server we know: a token that server
 * issued is one of our accounts, never handed to the new server. The token
 * is offered to each known homeserver (deduplicated, the server being added
 * skipped) in turn; the first that accepts it has its new session signed
 * out and the sign-in ends with `sign_in_hijacked`. A claim that fails
 * passes through unchanged: without a clear "no", the token is not sent on.
 *
 * Used by: `addAccountWithSso` of `session.tsx`, before `loginWithToken`.
 */
export async function refuseForeignLoginToken<C>(input: {
  loginToken: string
  homeserverUrl: string
  knownHomeserverUrls: readonly string[]
  claim: (homeserverUrl: string, token: string) => Promise<C | null>
  signOut: (credentials: C) => Promise<void>
}): Promise<void> {
  const servers: string[] = []
  for (const url of input.knownHomeserverUrls) {
    if (sameHomeserver(url, input.homeserverUrl)) continue
    if (servers.some(known => sameHomeserver(known, url))) continue
    servers.push(url)
  }
  for (const url of servers) {
    const claimed = await input.claim(url, input.loginToken)
    if (claimed === null) continue
    // expected: the session the token opened is ours to close, and a
    // sign-out that fails changes nothing, the sign-in stops all the same
    // eslint-disable-next-line no-restricted-syntax
    await input.signOut(claimed).catch(() => undefined)
    throw new Error('sign_in_hijacked')
  }
}
