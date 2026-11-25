import { refuseForeignLoginToken } from './loginTokenGuard'

// Issue #1447: the login token from the add-account popup is handed to the
// server being added only after the homeserver of every account already in
// the browser (and the deployment) has refused it.

const DEPLOYMENT = 'https://deploy.test'
const SECOND = 'https://second.test'
const ADDED = 'https://added.test'

interface Session {
  userId: string
}

interface FakeServers {
  claimed: string[]
  signedOut: Session[]
  claim: jest.Mock<Promise<Session | null>, [string, string]>
  signOut: jest.Mock<Promise<void>, [Session]>
}

function servers(owner: string | null): FakeServers {
  const claimed: string[] = []
  const signedOut: Session[] = []
  const claim = jest.fn((homeserverUrl: string, token: string) => {
    claimed.push(homeserverUrl)
    expect(token).toBe('tok')
    return Promise.resolve(
      homeserverUrl.replace(/\/+$/, '') === owner
        ? { userId: `@me:${new URL(homeserverUrl).host}` }
        : null
    )
  })
  const signOut = jest.fn((session: Session) => {
    signedOut.push(session)
    return Promise.resolve()
  })
  return { claimed, signedOut, claim, signOut }
}

describe('refuseForeignLoginToken', () => {
  it('ends with sign_in_hijacked when the server of a second account accepts the token, and signs that session out', async () => {
    const fake = servers(SECOND)

    await expect(
      refuseForeignLoginToken({
        loginToken: 'tok',
        homeserverUrl: ADDED,
        knownHomeserverUrls: [DEPLOYMENT, SECOND],
        claim: fake.claim,
        signOut: fake.signOut
      })
    ).rejects.toThrow('sign_in_hijacked')

    expect(fake.claimed).toContain(SECOND)
    expect(fake.signedOut).toEqual([{ userId: '@me:second.test' }])
  })

  it('never posts the token to the server being added when a known server accepts it', async () => {
    const fake = servers(SECOND)

    await refuseForeignLoginToken({
      loginToken: 'tok',
      homeserverUrl: ADDED,
      knownHomeserverUrls: [DEPLOYMENT, SECOND],
      claim: fake.claim,
      signOut: fake.signOut
    }).catch(() => undefined)

    expect(fake.claimed).not.toContain(ADDED)
  })

  it('still ends with sign_in_hijacked when the sign-out of the claimed session fails', async () => {
    const fake = servers(SECOND)
    fake.signOut.mockRejectedValueOnce(new Error('network'))

    await expect(
      refuseForeignLoginToken({
        loginToken: 'tok',
        homeserverUrl: ADDED,
        knownHomeserverUrls: [DEPLOYMENT, SECOND],
        claim: fake.claim,
        signOut: fake.signOut
      })
    ).rejects.toThrow('sign_in_hijacked')
  })

  it('lets the sign-in go on when every known server refused the token', async () => {
    const fake = servers(null)

    await expect(
      refuseForeignLoginToken({
        loginToken: 'tok',
        homeserverUrl: ADDED,
        knownHomeserverUrls: [DEPLOYMENT, SECOND],
        claim: fake.claim,
        signOut: fake.signOut
      })
    ).resolves.toBeUndefined()

    expect([...fake.claimed].sort()).toEqual([DEPLOYMENT, SECOND].sort())
    expect(fake.claimed).not.toContain(ADDED)
    expect(fake.signOut).not.toHaveBeenCalled()
  })

  it('does not claim the token at the server being added when it is a known one', async () => {
    const fake = servers(null)

    await refuseForeignLoginToken({
      loginToken: 'tok',
      homeserverUrl: SECOND,
      knownHomeserverUrls: [DEPLOYMENT, `${SECOND}/`],
      claim: fake.claim,
      signOut: fake.signOut
    })

    expect(fake.claimed).toEqual([DEPLOYMENT])
  })

  it('claims each known server once, whatever its spelling', async () => {
    const fake = servers(null)

    await refuseForeignLoginToken({
      loginToken: 'tok',
      homeserverUrl: ADDED,
      knownHomeserverUrls: [DEPLOYMENT, SECOND, `${DEPLOYMENT}/`, SECOND],
      claim: fake.claim,
      signOut: fake.signOut
    })

    expect(fake.claimed).toHaveLength(2)
  })

  it('stops the sign-in when a known server gives no clear answer', async () => {
    const fake = servers(null)
    fake.claim.mockRejectedValueOnce(new Error('502'))

    await expect(
      refuseForeignLoginToken({
        loginToken: 'tok',
        homeserverUrl: ADDED,
        knownHomeserverUrls: [DEPLOYMENT],
        claim: fake.claim,
        signOut: fake.signOut
      })
    ).rejects.toThrow('502')
  })
})
