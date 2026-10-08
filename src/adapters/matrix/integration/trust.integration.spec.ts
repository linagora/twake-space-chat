// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('a changed identity, on a real Synapse', () => {
  let alice: ChatUser
  let bob: ChatUser
  let roomId: string

  beforeAll(async () => {
    alice = await startUser(`trusta${RUN}`)
    bob = await startUser(`trustb${RUN}`)
    for (const user of [alice, bob]) {
      const setUp = await user.app.encryption.setUpRecovery('pointer')
      if (!setUp.ok) throw new Error(setUp.error)
    }
    roomId = await makeSharedRoom(alice, bob, true)
  }, 120_000)

  afterAll(() => {
    alice.chat.stop()
    bob.chat.stop()
  })

  it('warns once the identity of a member changes, until the user accepts it', async () => {
    const bobId = bob.chat.client.getUserId() ?? ''
    // Alice has seen the first identity of Bob: she trusts it on first use
    await alice.chat.client.getCrypto()?.getUserDeviceInfo([bobId], true)
    expect(await alice.app.encryption.fetchIdentityWarnings(roomId)).toEqual([])

    const reset = await bob.app.encryption.resetIdentity('pointer')
    expect(reset.ok).toBe(true)
    const warnings = await waitFor(async () => {
      await alice.chat.client.getCrypto()?.getUserDeviceInfo([bobId], true)
      const found = await alice.app.encryption.fetchIdentityWarnings(roomId)
      return found.length > 0 ? found : null
    })
    await alice.app.encryption.approveIdentity(bobId, 'pointer')

    expect(warnings.map(person => person.userId)).toEqual([bobId])
    expect(await alice.app.encryption.fetchIdentityWarnings(roomId)).toEqual([])
  }, 90_000)
})
