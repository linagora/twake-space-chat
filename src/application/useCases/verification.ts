import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type VerificationError
} from '@/application/ports/Encryption'
import { type DeviceVerification } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export interface Verification {
  fetch: () => Promise<DeviceVerification | null>
  subscribe: (listener: () => void) => () => void
  /** `deviceId`: verify that other device; null: this one, by any other. */
  request: (
    deviceId: string | null,
    input: InputMethod
  ) => Promise<Result<VerificationError>>
  accept: (input: InputMethod) => Promise<Result<VerificationError>>
  compare: (
    isSame: boolean,
    input: InputMethod
  ) => Promise<Result<VerificationError>>
  /** Emojis rather than the QR code. */
  useEmojis: (input: InputMethod) => Promise<Result<VerificationError>>
  /** The other device scanned the code: does it show a success? */
  confirmScan: (
    isOk: boolean,
    input: InputMethod
  ) => Promise<Result<VerificationError>>
  /** This device scanned the code of the other one with its camera. */
  scan: (
    code: Uint8Array,
    input: InputMethod
  ) => Promise<Result<VerificationError>>
  cancel: (input: InputMethod) => Promise<void>
}

/**
 * Verification of a device by another one: this device shows a QR code the
 * other scans, or both compare emojis.
 */
export function makeVerification(deps: {
  encryption: Encryption
  analytics: Analytics
}): Verification {
  const { encryption, analytics } = deps
  const tracked = async (
    action: () => Promise<Result<VerificationError>>
  ): Promise<Result<VerificationError>> => {
    const result = await action()
    if (!result.ok) {
      analytics.track({ name: 'verification_failed', errorCode: result.error })
    }
    return result
  }

  return {
    fetch: () => encryption.fetchVerification(),
    subscribe: listener => encryption.subscribeVerification(listener),
    request: (deviceId, input) => {
      analytics.track({
        name: 'verification_requested',
        input,
        target: deviceId === null ? 'this_device' : 'other_device'
      })
      return tracked(() => encryption.saveVerificationRequest(deviceId))
    },
    accept: input => {
      analytics.track({ name: 'verification_accepted', input })
      return tracked(() => encryption.saveVerificationAccept())
    },
    compare: (isSame, input) => {
      analytics.track({ name: 'verification_compared', input, isSame })
      return tracked(() => encryption.saveEmojiComparison(isSame))
    },
    useEmojis: input => {
      analytics.track({ name: 'verification_emojis_chosen', input })
      return tracked(() => encryption.saveEmojiStart())
    },
    confirmScan: (isOk, input) => {
      analytics.track({ name: 'verification_scan_confirmed', input, isOk })
      return tracked(() => encryption.saveScanConfirmation(isOk))
    },
    scan: (code, input) => {
      analytics.track({ name: 'verification_qr_scanned', input })
      return tracked(() => encryption.saveScannedCode(code))
    },
    cancel: input => {
      analytics.track({ name: 'verification_cancelled', input })
      return encryption.saveVerificationCancel()
    }
  }
}
