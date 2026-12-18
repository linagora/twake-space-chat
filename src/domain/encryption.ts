export type UndecryptableReason =
  | 'missing_keys'
  | 'historical'
  | 'before_joined'
  | 'withheld'
  | 'untrusted_sender'
  | 'unknown'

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
  isDeviceVerified: boolean
  hasKeyBackup: boolean
  hasSecretStorage: boolean
}

const RECOVERY_KEY = /^[1-9A-HJ-NP-Za-km-z]{48}$/

export function normalizeKeyOrPhrase(input: string): string | null {
  const key = input.replace(/\s+/g, '')
  if (RECOVERY_KEY.test(key)) return key
  const phrase = input.trim()
  return phrase === '' ? null : phrase
}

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
  name: string
}

export type UserTrust = 'verified' | 'unverified' | 'unavailable'

export interface DeviceVerification {
  phase: VerificationPhase
  peer?: string
  emojis: readonly VerificationEmoji[]
  decimals?: readonly [number, number, number]
  qrCode: Uint8Array | null
}

export interface Device {
  id: string
  name: string | null
  lastSeenAt: number | null
  isCurrent: boolean
  isVerified: boolean
  hasEncryption: boolean
  isBlocked: boolean
}

export function isNotificationService(device: Pick<Device, 'name'>): boolean {
  return /\bnse\b|notification service extension|twake chat notifications/i.test(
    device.name ?? ''
  )
}
