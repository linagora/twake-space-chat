import { InMemoryEncryption } from '@/adapters/memory/InMemoryEncryption'
import { InMemoryRecoveryVault } from '@/adapters/memory/InMemoryRecoveryVault'

import { makeUnlockDevice } from './unlockDevice'

const KEY = 'EsTc3jGqbn9a'
const NEW_ACCOUNT = { isDeviceVerified: false, hasKeyBackup: false }

describe('unlockDevice', () => {
  it('verifies a new device with the key the vault keeps', async () => {
    const encryption = new InMemoryEncryption({ validKey: KEY })
    const recoveryVault = new InMemoryRecoveryVault({ recoveryKey: KEY })

    const outcome = await makeUnlockDevice({ encryption, recoveryVault })()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(true)
  })

  it('does nothing on a device already verified', async () => {
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      security: { isDeviceVerified: true, hasKeyBackup: true }
    })

    const outcome = await makeUnlockDevice({
      encryption,
      recoveryVault: new InMemoryRecoveryVault({ recoveryKey: KEY })
    })()

    expect(outcome).toEqual({ status: 'already_verified' })
    expect(encryption.submittedKeys).toEqual([])
  })

  it('sets up a new account and gives its key to the vault', async () => {
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      security: NEW_ACCOUNT
    })
    const recoveryVault = new InMemoryRecoveryVault()

    const outcome = await makeUnlockDevice({ encryption, recoveryVault })()

    expect(outcome).toEqual({ status: 'set_up' })
    expect(recoveryVault.recoveryKey).toBe(KEY)
  })

  it('hands the key back when the vault refuses it, so it is not lost', async () => {
    const outcome = await makeUnlockDevice({
      encryption: new InMemoryEncryption({
        validKey: KEY,
        security: NEW_ACCOUNT
      }),
      recoveryVault: new InMemoryRecoveryVault({ isFailing: true })
    })()

    expect(outcome).toEqual({ status: 'set_up_not_saved', recoveryKey: KEY })
  })

  it('asks the user when the account is set up and the vault has no key', async () => {
    const outcome = await makeUnlockDevice({
      encryption: new InMemoryEncryption({ validKey: KEY }),
      recoveryVault: new InMemoryRecoveryVault()
    })()

    expect(outcome).toEqual({ status: 'needs_key' })
  })

  it('asks the user when the key of the vault is not the one of the account', async () => {
    const encryption = new InMemoryEncryption({ validKey: KEY })

    const outcome = await makeUnlockDevice({
      encryption,
      recoveryVault: new InMemoryRecoveryVault({ recoveryKey: 'stale' })
    })()

    expect(outcome).toEqual({ status: 'needs_key' })
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(
      false
    )
  })
})
