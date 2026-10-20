import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRecoveryVault } from '@/test/fakes/InMemoryRecoveryVault'

import { makeUnlockDevice } from './unlockDevice'

const KEY = 'EsTc3jGqbn9a'
const OTHER_KEY = 'AbCd1234EfGh'
const NEW_ACCOUNT = {
  isDeviceVerified: false,
  hasKeyBackup: false,
  hasSecretStorage: false
}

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
      security: {
        isDeviceVerified: true,
        hasKeyBackup: true,
        hasSecretStorage: true
      }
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

  it('waits for the key another device is about to keep, when the account is set up and the vault empty', async () => {
    const encryption = new InMemoryEncryption({ validKey: KEY })
    const recoveryVault = new InMemoryRecoveryVault()
    let polls = 0

    const outcome = await makeUnlockDevice({
      encryption,
      recoveryVault,
      wait: async () => {
        // The other device keeps its key during the third second
        polls += 1
        if (polls === 3) await recoveryVault.saveRecoveryKey(KEY)
      }
    })()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect(polls).toBe(3)
  })

  it('takes the key of the device that kept its key first, when both set up at once', async () => {
    // This device makes its own key (OTHER_KEY); the vault already holds
    // the key of the other device (KEY), which is the one of the account:
    // nothing is built here, the key of the vault is taken
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      security: NEW_ACCOUNT,
      setUpKey: OTHER_KEY
    })
    const recoveryVault = new InMemoryRecoveryVault({ recoveryKey: KEY })
    // The vault looked empty a moment ago
    const fetches = jest
      .spyOn(recoveryVault, 'fetchRecoveryKey')
      .mockResolvedValueOnce(null)

    const outcome = await makeUnlockDevice({ encryption, recoveryVault })()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect(encryption.submittedKeys).toEqual([KEY])
    expect(recoveryVault.recoveryKey).toBe(KEY)
    fetches.mockRestore()
  })

  it('lets go of the reserved key and waits for the other device when its own setup failed', async () => {
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      security: NEW_ACCOUNT,
      setUpError: 'reauthentication_failed'
    })
    const recoveryVault = new InMemoryRecoveryVault()

    const outcome = await makeUnlockDevice({
      encryption,
      recoveryVault,
      wait: async () => {
        // The reserved key is gone: the other device keeps its own
        expect(recoveryVault.recoveryKey).toBeNull()
        await recoveryVault.saveRecoveryKey(KEY)
      }
    })()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect(recoveryVault.recoveryKey).toBe(KEY)
  })

  it('tries again while the other device finishes its key backup', async () => {
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      backupReadyAfter: 2
    })

    const outcome = await makeUnlockDevice({
      encryption,
      recoveryVault: new InMemoryRecoveryVault({ recoveryKey: KEY }),
      wait: () => Promise.resolve()
    })()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect(encryption.submittedKeys).toEqual([KEY, KEY, KEY])
  })

  it('makes the backup itself when the device that set up never kept its backup key', async () => {
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      backupReadyAfter: Number.POSITIVE_INFINITY
    })

    const outcome = await makeUnlockDevice({
      encryption,
      recoveryVault: new InMemoryRecoveryVault({ recoveryKey: KEY }),
      wait: () => Promise.resolve()
    })()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect(encryption.createdBackups).toBe(1)
    // Only once the other device had its time: 20 tries a second apart
    expect(encryption.submittedKeys).toHaveLength(21)
  })

  it('asks the user when the account is set up and the vault has no key', async () => {
    const outcome = await makeUnlockDevice({
      encryption: new InMemoryEncryption({ validKey: KEY }),
      recoveryVault: new InMemoryRecoveryVault(),
      wait: () => Promise.resolve()
    })()

    expect(outcome).toEqual({ status: 'needs_key' })
  })

  it('starts over when the key of the vault is dead and the account has no encryption', async () => {
    // The device that reserved the key died before building anything
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      security: NEW_ACCOUNT
    })
    const recoveryVault = new InMemoryRecoveryVault({ recoveryKey: 'dead' })

    const outcome = await makeUnlockDevice({ encryption, recoveryVault })()

    expect(outcome).toEqual({ status: 'set_up' })
    expect(recoveryVault.recoveryKey).toBe(KEY)
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(true)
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
