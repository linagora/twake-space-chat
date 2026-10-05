import { type Encryption } from '@/application/ports/Encryption'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'

/**
 * - `already_verified`: nothing to do.
 * - `verified_from_vault`: the key kept by the vault verified the device.
 * - `set_up`: the account had no encryption; it was created and its key kept.
 * - `set_up_not_saved`: created, but the vault refused the key: the user must
 *   be shown the key, or it is lost with this device.
 * - `needs_key`: the account is set up and the vault has no (valid) key: the
 *   user enters it.
 */
export type UnlockDeviceOutcome =
  | { status: 'already_verified' }
  | { status: 'verified_from_vault' }
  | { status: 'set_up' }
  | { status: 'set_up_not_saved'; recoveryKey: string }
  | { status: 'needs_key' }

export type UnlockDevice = () => Promise<UnlockDeviceOutcome>

/**
 * Makes a device able to read the encrypted history without asking the user
 * anything, the way Twake Chat does: the recovery key lives in the vault.
 * Runs once after sign-in; it is not a user action, so it tracks nothing.
 */
export function makeUnlockDevice(deps: {
  encryption: Encryption
  recoveryVault: RecoveryVault
}): UnlockDevice {
  const { encryption, recoveryVault } = deps

  return async () => {
    const security = await encryption.fetchDeviceSecurity()
    if (security.isDeviceVerified) return { status: 'already_verified' }

    const storedKey = await recoveryVault.fetchRecoveryKey()
    if (storedKey !== null) {
      const verified = await encryption.saveDeviceVerification(storedKey)
      return { status: verified.ok ? 'verified_from_vault' : 'needs_key' }
    }

    // Refuses by itself when the account already has encryption set up
    const setUp = await encryption.saveRecoverySetup()
    if (!setUp.ok) return { status: 'needs_key' }
    const saved = await recoveryVault.saveRecoveryKey(setUp.recoveryKey)
    return saved.ok
      ? { status: 'set_up' }
      : { status: 'set_up_not_saved', recoveryKey: setUp.recoveryKey }
  }
}
