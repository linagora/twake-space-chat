/**
 * Why a message cannot be read, in terms the user can act on:
 * - `missing_keys`: this device does not have the key; restoring the history
 *   with the recovery key usually brings it.
 * - `withheld`: the sender chose not to share the key with this device.
 * - `untrusted_sender`: the sender's device cannot be trusted.
 */
export type UndecryptableReason =
  'missing_keys' | 'withheld' | 'untrusted_sender' | 'unknown'

export interface DeviceSecurity {
  /** This device is verified: the keys of the account can be trusted on it. */
  isDeviceVerified: boolean
  /** The account has a key backup, so history can be restored. */
  hasKeyBackup: boolean
}

/**
 * The recovery key as the user pastes it: groups of four characters separated
 * by spaces or line breaks. Null when nothing is left.
 */
export function normalizeRecoveryKey(input: string): string | null {
  const key = input.replace(/\s+/g, '')
  return key === '' ? null : key
}
