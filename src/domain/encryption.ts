/**
 * Why a message cannot be read, in terms the user can act on:
 * - `missing_keys`: this device does not have the key; restoring the history
 *   with the recovery key usually brings it.
 * - `historical`: sent before this device was created; only a backup could
 *   hold its key.
 * - `before_joined`: sent before the user joined the room; no key will come.
 * - `withheld`: the sender chose not to share the key with this device.
 * - `untrusted_sender`: the sender's device cannot be trusted.
 */
export type UndecryptableReason =
  | 'missing_keys'
  | 'historical'
  | 'before_joined'
  | 'withheld'
  | 'untrusted_sender'
  | 'unknown'

/**
 * The help under an unreadable message (`chat.undecryptableHelp…`). Verifying
 * the device is advised only while it is not verified and a key may still
 * come; otherwise the text says why none will.
 */
export function undecryptableHelpKey(
  reason: UndecryptableReason,
  isDeviceVerified: boolean
): string {
  switch (reason) {
    case 'before_joined':
      return 'chat.undecryptableHelpBeforeJoined'
    case 'withheld':
      return 'chat.undecryptableHelpWithheld'
    case 'untrusted_sender':
      return 'chat.undecryptableHelpUntrusted'
    case 'historical':
      return isDeviceVerified
        ? 'chat.undecryptableHelpHistorical'
        : 'chat.undecryptableHelp'
    default:
      return isDeviceVerified
        ? 'chat.undecryptableHelpNoKey'
        : 'chat.undecryptableHelp'
  }
}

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

const RECOVERY_KEY = /^[1-9A-HJ-NP-Za-km-z]{48}$/

/**
 * What the user typed to unlock the secret storage: a recovery key (48 base58
 * characters, pasted in groups: spaces removed) or else a Security Phrase
 * (trimmed only, its spaces mean something). Null when nothing is left.
 */
export function normalizeKeyOrPhrase(input: string): string | null {
  const key = input.replace(/\s+/g, '')
  if (RECOVERY_KEY.test(key)) return key
  const phrase = input.trim()
  return phrase === '' ? null : phrase
}

/**
 * Where an interactive verification between two devices of the user stands:
 * - `incoming`: another device asks to verify this one; the user accepts.
 * - `waiting`: the other device has to answer or start.
 * - `asking`: every other device was asked; none answered yet.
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
  | 'asking'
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

/**
 * Whether the user can verify a person: `unavailable` when this device holds
 * no user-signing key, or the person has no identity to verify.
 */
export type UserTrust = 'verified' | 'unverified' | 'unavailable'

export interface DeviceVerification {
  phase: VerificationPhase
  /** The person compared with, when it is not one of the user's devices. */
  peer?: string
  /** Shown while comparing, empty otherwise. */
  emojis: readonly VerificationEmoji[]
  /** Shown while comparing when the other device negotiated only the decimal SAS (no emojis). */
  decimals?: readonly [number, number, number]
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

/**
 * The session of the notification service extension of the Twake phone app
 * (iOS « NSE »): a background process that can neither show nor answer a
 * verification. Told by the name it gave itself: the whole word `nse`, the
 * spelled-out name, or the phrase « Twake Chat notifications » (the names seen:
 * NSE, Notification Service Extension, Twake Chat notifications).
 */
export function isNotificationService(device: Pick<Device, 'name'>): boolean {
  return /\bnse\b|notification service extension|twake chat notifications/i.test(
    device.name ?? ''
  )
}
