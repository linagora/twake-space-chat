// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { startUser, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('devices and identity reset on a real Synapse', () => {
  let first: ChatUser
  let second: ChatUser

  beforeAll(async () => {
    first = await startUser(`devices${RUN}`)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    second = await startUser(`devices${RUN}`, { isNewDevice: true })
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.chat.stop()
  })

  it('lists the devices, this one first and verified, then signs the other out', async () => {
    const devices = await first.app.encryption.fetchDevices()
    const secondId = second.chat.client.getDeviceId() ?? ''

    expect(devices[0]).toMatchObject({ isCurrent: true, isVerified: true })
    expect(devices.find(device => device.id === secondId)).toMatchObject({
      isCurrent: false,
      isVerified: false
    })

    const removed = await first.app.encryption.removeDevice(
      [secondId],
      'pointer'
    )

    expect(removed).toEqual({ ok: true })
    expect(
      (await first.app.encryption.fetchDevices()).map(device => device.id)
    ).not.toContain(secondId)
  })

  it('resets the identity: a new recovery key, and this device still verified', async () => {
    const result = await first.app.encryption.resetIdentity('pointer')

    expect(result).toMatchObject({ ok: true, keySaved: false })
    expect(result.ok && !result.keySaved ? result.recoveryKey : '').toMatch(
      /^Es/
    )
    expect(
      (await first.app.encryption.fetchDeviceSecurity()).isDeviceVerified
    ).toBe(true)
  })
})
