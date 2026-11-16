// One suite of behaviours for `Encryption`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// The subject is a new account on its first device: no recovery key, no key
// backup yet. Verification flows are `Verification`, not covered here.
import { type Encryption } from '@/application/ports/Encryption'

export interface EncryptionSubject {
  port: Encryption
  /** The device the port runs on. */
  currentDeviceId: string
  /** A room of the user without encryption. */
  plainRoomId: string
  /** A room of the user with encryption on. */
  encryptedRoomId: string
  /** Polls `read` until it gives a value: the fake is instant. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

export function describeEncryptionContract(
  make: () => Promise<EncryptionSubject>
): void {
  let subject: EncryptionSubject
  let port: Encryption

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  it('starts a new account without a verified device nor a key backup', async () => {
    expect(await port.fetchDeviceSecurity()).toEqual({
      isDeviceVerified: false,
      hasKeyBackup: false,
      hasSecretStorage: false
    })
  })

  it('sets a new account up: the key given, the device verified, the backup made', async () => {
    const key = await port.createRecoveryKey()

    const result = await port.saveRecoverySetup(key)

    expect(result.ok).toBe(true)
    expect(result.ok && result.recoveryKey).not.toBe('')
    expect(await port.fetchDeviceSecurity()).toEqual({
      isDeviceVerified: true,
      hasKeyBackup: true,
      hasSecretStorage: true
    })
  })

  it('never replaces the recovery key of an account that has one', async () => {
    await port.saveRecoverySetup(await port.createRecoveryKey())

    const again = await port.saveRecoverySetup(await port.createRecoveryKey())

    expect(again).toEqual({ ok: false, error: 'already_set_up' })
  })

  it('knows the key of its own device', async () => {
    expect(await port.fetchOwnDeviceKey()).not.toBeNull()
  })

  it('lists this device first, as the current one', async () => {
    const [first] = await port.fetchDevices()

    expect(first).toMatchObject({
      id: subject.currentDeviceId,
      isCurrent: true
    })
  })

  it('names a device, and lists it under that name', async () => {
    expect(
      await port.saveDeviceName(subject.currentDeviceId, 'Contract laptop')
    ).toEqual({ ok: true })

    await subject.settle(async () =>
      (await port.fetchDevices()).find(
        device =>
          device.id === subject.currentDeviceId &&
          device.name === 'Contract laptop'
      )
    )
  })

  it('drops the session of an encrypted room', async () => {
    expect(await port.saveSessionDiscard(subject.encryptedRoomId)).toEqual({
      ok: true
    })
  })

  it('has no session to drop in a room without encryption', async () => {
    expect(await port.saveSessionDiscard(subject.plainRoomId)).toEqual({
      ok: false,
      error: 'not_encrypted'
    })
  })
}
