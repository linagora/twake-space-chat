// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { type DeviceVerification } from '@/domain/encryption'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

const phaseOf = async (
  user: ChatUser,
  phase: DeviceVerification['phase']
): Promise<DeviceVerification> =>
  waitFor(async () => {
    const verification = await user.app.verification.fetch()
    return verification?.phase === phase ? verification : null
  })

describe('verification of a new device by another one, on a real Synapse', () => {
  let first: ChatUser
  let second: ChatUser

  beforeAll(async () => {
    first = await startUser(`verify${RUN}`)
    // The first device creates the identity of the account
    const setUp = await first.app.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    second = await startUser(`verify${RUN}`, { isNewDevice: true })
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.chat.stop()
  })

  it('shows the same emojis on both devices, and verifies the new one once both confirm', async () => {
    expect((await second.app.fetchDeviceSecurity()).isDeviceVerified).toBe(
      false
    )

    await second.app.verification.request(null, 'pointer')
    await phaseOf(first, 'incoming')
    await first.app.verification.accept('pointer')
    const onFirst = await phaseOf(first, 'comparing')
    const onSecond = await phaseOf(second, 'comparing')
    await Promise.all([
      first.app.verification.compare(true, 'pointer'),
      second.app.verification.compare(true, 'pointer')
    ])
    await phaseOf(second, 'done')
    const security = await waitFor(async () => {
      const current = await second.app.fetchDeviceSecurity()
      return current.isDeviceVerified ? current : null
    })

    expect(onFirst.emojis).toHaveLength(7)
    expect(onSecond.emojis).toEqual(onFirst.emojis)
    expect(security.isDeviceVerified).toBe(true)
  }, 90_000)
})
