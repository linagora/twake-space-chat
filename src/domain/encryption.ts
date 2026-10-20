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
  /**
   * The account has a secret storage: a recovery key, or another device,
   * can still unlock this one even without a backup.
   */
  hasSecretStorage: boolean
}

/**
 * The recovery key as the user pastes it: groups of four characters separated
 * by spaces or line breaks. Null when nothing is left.
 */
export function normalizeRecoveryKey(input: string): string | null {
  const key = input.replace(/\s+/g, '')
  return key === '' ? null : key
}

/**
 * Where an interactive verification between two devices of the user stands:
 * - `incoming`: another device asks to verify this one; the user accepts.
 * - `waiting`: the other device has to answer or start.
 * - `showing_qr`: this device shows a QR code for the other one to scan; the
 *   user may compare emojis instead.
 * - `choosing`: both agreed, this device has no code to show: the other one
 *   shows its own, or the user compares emojis.
 * - `qr_scanned`: the other device scanned the code; the user confirms that
 *   it shows a success.
 * - `scanned`: this device scanned the code of the other one; the other
 *   device confirms.
 * - `comparing`: both devices show the same emojis; the user compares them.
 * - `done`: this device is verified; `cancelled`: it stopped, nothing changed.
 */
export type VerificationPhase =
  | 'incoming'
  | 'waiting'
  | 'showing_qr'
  | 'choosing'
  | 'qr_scanned'
  | 'scanned'
  | 'comparing'
  | 'done'
  | 'cancelled'

export interface VerificationEmoji {
  symbol: string
  /** The English name of the emoji in the Matrix list. */
  name: string
}

export interface DeviceVerification {
  phase: VerificationPhase
  /** Shown while comparing, empty otherwise. */
  emojis: readonly VerificationEmoji[]
  /** The code to show while `showing_qr`, null otherwise. */
  qrCode: Uint8Array | null
}

/** A device (session) of the user. */
export interface Device {
  id: string
  /** As the device named itself; null when it did not. */
  name: string | null
  /** Epoch milliseconds; null when the server does not know. */
  lastSeenAt: number | null
  isCurrent: boolean
  /** Signed by the identity of the user: confirmed, never assumed. */
  isVerified: boolean
  /** It published encryption keys: it can be verified, and read messages. */
  hasEncryption: boolean
  /** Blocked on this browser: it gets no message keys from here (D87). */
  isBlocked: boolean
}
