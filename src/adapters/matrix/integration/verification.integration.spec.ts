// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { type DeviceVerification } from '@/domain/encryption'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

const phaseOf = async (
  user: ChatUser,
  phase: DeviceVerification['phase']
): Promise<DeviceVerification> =>
  waitFor(async () => {
    const verification = await user.app.encryption.verification.fetch()
    return verification?.phase === phase ? verification : null
  })

describe('verification of a new device by another one, on a real Synapse', () => {
  let first: ChatUser
  let second: ChatUser

  beforeAll(async () => {
    first = await startUser(`verify${RUN}`)
    // The first device creates the identity of the account
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    second = await startUser(`verify${RUN}`, { isNewDevice: true })
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.chat.stop()
  })

  it('shows the same emojis on both devices, and verifies the new one once both confirm', async () => {
    expect(
      (await second.app.encryption.fetchDeviceSecurity()).isDeviceVerified
    ).toBe(false)

    await second.app.encryption.verification.request(null, 'pointer')
    // Asked of every other device, until one answers
    await phaseOf(second, 'asking')
    await phaseOf(first, 'incoming')
    await first.app.encryption.verification.accept('pointer')
    // The first device shows a code; the user prefers the emojis
    const shown = await phaseOf(first, 'showing_qr')
    expect(shown.qrCode).not.toBeNull()
    await first.app.encryption.verification.useEmojis('pointer')
    const onFirst = await phaseOf(first, 'comparing')
    const onSecond = await phaseOf(second, 'comparing')
    await Promise.all([
      first.app.encryption.verification.compare(true, 'pointer'),
      second.app.encryption.verification.compare(true, 'pointer')
    ])
    await phaseOf(second, 'done')
    const security = await waitFor(async () => {
      const current = await second.app.encryption.fetchDeviceSecurity()
      return current.isDeviceVerified ? current : null
    })

    expect(onFirst.emojis).toHaveLength(7)
    expect(onSecond.emojis).toEqual(onFirst.emojis)
    expect(security.isDeviceVerified).toBe(true)
  }, 90_000)

  it('waits for the one device it asks, with no word of the recovery key', async () => {
    const deviceId = second.chat.client.getDeviceId()
    if (!deviceId) throw new Error('no device id')

    await first.app.encryption.verification.request(deviceId, 'pointer')

    await phaseOf(first, 'waiting')
    await first.app.encryption.verification.cancel('pointer')
  }, 60_000)
})

describe('verification of a new device that scans the code of another one', () => {
  let first: ChatUser
  let second: ChatUser

  beforeAll(async () => {
    first = await startUser(`scanner${RUN}`)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    second = await startUser(`scanner${RUN}`, { isNewDevice: true })
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.chat.stop()
  })

  it('verifies the new device once it scanned the code and the other device confirmed', async () => {
    await second.app.encryption.verification.request(null, 'pointer')
    await phaseOf(first, 'incoming')
    await first.app.encryption.verification.accept('pointer')
    const shown = await phaseOf(first, 'showing_qr')
    if (!shown.qrCode) throw new Error('No code shown')

    // The camera of the new device read the code of the first one
    const scanned = await second.app.encryption.verification.scan(
      shown.qrCode,
      'pointer'
    )
    expect(scanned).toEqual({ ok: true })
    expect((await second.app.encryption.verification.fetch())?.phase).toBe(
      'scanned'
    )

    await phaseOf(first, 'qr_scanned')
    await first.app.encryption.verification.confirmScan(true, 'pointer')
    await phaseOf(second, 'done')
    const security = await waitFor(async () => {
      const current = await second.app.encryption.fetchDeviceSecurity()
      return current.isDeviceVerified ? current : null
    })

    expect(security.isDeviceVerified).toBe(true)
  }, 90_000)
})

describe('verification of a new device by scanning the code of another one', () => {
  let first: ChatUser
  let second: ChatUser

  beforeAll(async () => {
    first = await startUser(`scan${RUN}`)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    second = await startUser(`scan${RUN}`, { isNewDevice: true })
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.chat.stop()
  })

  it('verifies the new device once the user confirms that it scanned the code', async () => {
    await second.app.encryption.verification.request(null, 'pointer')
    await phaseOf(first, 'incoming')
    await first.app.encryption.verification.accept('pointer')
    const shown = await phaseOf(first, 'showing_qr')
    if (!shown.qrCode) throw new Error('No code shown')

    // The new device scans the code, as a camera would: no camera here, the
    // bytes go straight to its SDK
    const userId = second.chat.client.getUserId() ?? ''
    const request = second.chat.client
      .getCrypto()
      ?.getVerificationRequestsToDeviceInProgress(userId)[0]
    if (!request) throw new Error('No request on the new device')
    const verifier = await request.scanQRCode(
      new Uint8ClampedArray(shown.qrCode)
    )
    void verifier.verify()

    await phaseOf(first, 'qr_scanned')
    await first.app.encryption.verification.confirmScan(true, 'pointer')
    await phaseOf(second, 'done')
    const security = await waitFor(async () => {
      const current = await second.app.encryption.fetchDeviceSecurity()
      return current.isDeviceVerified ? current : null
    })

    expect(security.isDeviceVerified).toBe(true)
  }, 90_000)
})

describe('verification of a new device when no other device can answer', () => {
  let second: ChatUser

  afterAll(() => {
    second.chat.stop()
  })

  it('is refused at once rather than waiting for no one', async () => {
    const first = await startUser(`alone${RUN}`)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    // The only device the identity signed is gone
    first.chat.stop()
    await first.chat.client.logout(true)
    second = await startUser(`alone${RUN}`, { isNewDevice: true })

    const result = await second.app.encryption.verification.request(
      null,
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'no_other_device' })
  }, 120_000)
})
