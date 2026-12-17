import { sameHomeserver } from '@/adapters/matrix/discoverHomeserver'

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
    // eslint-disable-next-line no-restricted-syntax
    await input.signOut(claimed).catch(() => undefined)
    throw new Error('sign_in_hijacked')
  }
}
