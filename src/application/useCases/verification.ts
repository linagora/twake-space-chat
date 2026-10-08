import {
  type AnalyticsEvent,
  type InputMethod
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type VerificationError
} from '@/application/ports/Encryption'
import { type DeviceVerification } from '@/domain/encryption'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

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
  encryption: Pick<
    Encryption,
    | 'fetchVerification'
    | 'saveEmojiComparison'
    | 'saveEmojiStart'
    | 'saveScanConfirmation'
    | 'saveScannedCode'
    | 'saveVerificationAccept'
    | 'saveVerificationCancel'
    | 'saveVerificationRequest'
    | 'subscribeVerification'
  >
  analytics: Analytics
}): Verification {
  const { encryption, analytics } = deps
  const failed = (errorCode: string): AnalyticsEvent => ({
    name: 'verification_failed',
    errorCode
  })

  return {
    fetch: () => encryption.fetchVerification(),
    subscribe: listener => encryption.subscribeVerification(listener),
    request: (deviceId, input) =>
      tracked(
        analytics,
        {
          name: 'verification_requested',
          input,
          target: deviceId === null ? 'this_device' : 'other_device'
        },
        () => encryption.saveVerificationRequest(deviceId),
        failed
      ),
    accept: input =>
      tracked(
        analytics,
        { name: 'verification_accepted', input },
        () => encryption.saveVerificationAccept(),
        failed
      ),
    compare: (isSame, input) =>
      tracked(
        analytics,
        { name: 'verification_compared', input, isSame },
        () => encryption.saveEmojiComparison(isSame),
        failed
      ),
    useEmojis: input =>
      tracked(
        analytics,
        { name: 'verification_emojis_chosen', input },
        () => encryption.saveEmojiStart(),
        failed
      ),
    confirmScan: (isOk, input) =>
      tracked(
        analytics,
        { name: 'verification_scan_confirmed', input, isOk },
        () => encryption.saveScanConfirmation(isOk),
        failed
      ),
    scan: (code, input) =>
      tracked(
        analytics,
        { name: 'verification_qr_scanned', input },
        () => encryption.saveScannedCode(code),
        failed
      ),
    cancel: input => {
      analytics.track({ name: 'verification_cancelled', input })
      return encryption.saveVerificationCancel()
    }
  }
}
