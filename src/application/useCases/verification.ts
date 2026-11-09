import {
  type AnalyticsEvent,
  type InputMethod
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type VerificationError } from '@/application/ports/Encryption'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type Verification as VerificationPort } from '@/application/ports/Verification'
import { type DeviceVerification, type UserTrust } from '@/domain/encryption'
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
  /** Compare emojis with that person, in their direct room. */
  requestPerson: (
    userId: string,
    input: InputMethod
  ) => Promise<Result<VerificationError>>
  fetchTrust: (userId: string) => Promise<UserTrust>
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
  /**
   * Forgets a finished verification once its outcome was seen, so that it
   * does not show again in another tab or after a reload: the shared worker
   * keeps it otherwise. Used by DeviceVerificationDialog when it closes.
   */
  dismiss: () => Promise<void>
}

/**
 * Verification of a device by another one: this device shows a QR code the
 * other scans, or both compare emojis.
 */
export function makeVerification(deps: {
  verification: VerificationPort
  roomManagement: Pick<RoomManagement, 'saveDirectRoom'>
  analytics: Analytics
}): Verification {
  const { verification, roomManagement, analytics } = deps
  const failed = (errorCode: string): AnalyticsEvent => ({
    name: 'verification_failed',
    errorCode
  })

  return {
    fetch: () => verification.fetchVerification(),
    subscribe: listener => verification.subscribeVerification(listener),
    request: (deviceId, input) =>
      tracked(
        analytics,
        {
          name: 'verification_requested',
          input,
          target: deviceId === null ? 'this_device' : 'other_device'
        },
        () => verification.saveVerificationRequest(deviceId),
        failed
      ),
    requestPerson: (userId, input) =>
      tracked(
        analytics,
        { name: 'verification_requested', input, target: 'person' },
        async () => {
          const room = await roomManagement.saveDirectRoom(userId)
          return room.ok
            ? verification.saveUserVerificationRequest(userId, room.roomId)
            : ({ ok: false, error: 'request_failed' } as const)
        },
        failed
      ),
    fetchTrust: userId => verification.fetchUserTrust(userId),
    accept: input =>
      tracked(
        analytics,
        { name: 'verification_accepted', input },
        () => verification.saveVerificationAccept(),
        failed
      ),
    compare: (isSame, input) =>
      tracked(
        analytics,
        { name: 'verification_compared', input, isSame },
        () => verification.saveEmojiComparison(isSame),
        failed
      ),
    useEmojis: input =>
      tracked(
        analytics,
        { name: 'verification_emojis_chosen', input },
        () => verification.saveEmojiStart(),
        failed
      ),
    confirmScan: (isOk, input) =>
      tracked(
        analytics,
        { name: 'verification_scan_confirmed', input, isOk },
        () => verification.saveScanConfirmation(isOk),
        failed
      ),
    scan: (code, input) =>
      tracked(
        analytics,
        { name: 'verification_qr_scanned', input },
        () => verification.saveScannedCode(code),
        failed
      ),
    cancel: input => {
      analytics.track({ name: 'verification_cancelled', input })
      return verification.saveVerificationCancel()
    },
    // No event: nothing is cancelled, and the click is captured already
    // (ui/analyticsCapture)
    dismiss: () => verification.saveVerificationCancel()
  }
}
