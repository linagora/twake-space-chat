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
  /** Another member of both rooms, on one device this one never verified. */
  otherMember: {
    userId: string
    deviceId: string
    /**
     * The member sets their cross-signing identity up, which signs their
     * device; gives the master key they publish (unpadded base64).
     */
    publishIdentity: () => Promise<string>
  }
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

  // Issue #1571: Settings tells a stale key kept by ToM from a good one
  it('says the key of its own setup opens the secret storage', async () => {
    const key = await port.createRecoveryKey()
    await port.saveRecoverySetup(key)

    expect(await port.fetchKeyOpensStorage(key)).toBe(true)
  })

  it('says a key that is not the one of the account does not open the secret storage', async () => {
    await port.saveRecoverySetup(await port.createRecoveryKey())

    expect(await port.fetchKeyOpensStorage('not the key of this account')).toBe(
      false
    )
  })

  it('checks a key without verifying the device', async () => {
    const key = await port.createRecoveryKey()
    const before = await port.fetchDeviceSecurity()

    await port.fetchKeyOpensStorage(key)

    expect(await port.fetchDeviceSecurity()).toEqual(before)
    expect(before.isDeviceVerified).toBe(false)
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

  // Issue #1448: the « Verified by Twake » badge reads what this device's
  // encryption says of a device, never who the user is (D212)
  it('says a device of another member it never verified is not verified', async () => {
    const { userId, deviceId } = subject.otherMember

    expect(await port.fetchDeviceVerified(userId, deviceId)).toBe(false)
  })

  it('says a device it does not know is not verified', async () => {
    expect(
      await port.fetchDeviceVerified(subject.otherMember.userId, 'NOSUCHDEVICE')
    ).toBe(false)
  })

  it('says a device trusted on the word of the party trusted for it is verified', async () => {
    const { userId, deviceId, publishIdentity } = subject.otherMember
    const masterKey = await publishIdentity()

    expect(await port.saveTrustedDevice(userId, deviceId, masterKey)).toEqual({
      ok: true
    })
    await subject.settle(() => port.fetchDeviceVerified(userId, deviceId))
  })

  it('leaves a device unverified when the master key vouched for is not the one published', async () => {
    const { userId, deviceId, publishIdentity } = subject.otherMember
    await publishIdentity()

    expect(
      await port.saveTrustedDevice(userId, deviceId, 'bm90IHRoZSBrZXk')
    ).toEqual({ ok: false, error: 'identity_mismatch' })
    expect(await port.fetchDeviceVerified(userId, deviceId)).toBe(false)
  })

  it('has no session to drop in a room without encryption', async () => {
    expect(await port.saveSessionDiscard(subject.plainRoomId)).toEqual({
      ok: false,
      error: 'not_encrypted'
    })
  })
}
