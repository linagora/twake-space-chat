import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type VerificationError
} from '@/application/ports/Encryption'
import { type Result } from '@/domain/result'

export type TrackProfileOpened = (
  roomId: string,
  source: 'author' | 'mention',
  input: InputMethod
) => void

/** The profile of a person opened from a message: never who, only where from. */
export function makeTrackProfileOpened(deps: {
  analytics: Analytics
}): TrackProfileOpened {
  return (roomId, source, input) => {
    deps.analytics.track({ name: 'profile_opened', roomId, source, input })
  }
}

export type FetchIdentityNeedsApproval = (userId: string) => Promise<boolean>

export function makeFetchIdentityNeedsApproval(deps: {
  encryption: Encryption
}): FetchIdentityNeedsApproval {
  return userId => deps.encryption.fetchIdentityNeedsApproval(userId)
}

export type ApproveIdentity = (
  userId: string,
  input: InputMethod
) => Promise<Result<VerificationError>>

/** The user accepts the new identity of a person: messages flow again. */
export function makeApproveIdentity(deps: {
  encryption: Encryption
  analytics: Analytics
}): ApproveIdentity {
  return (userId, input) => {
    deps.analytics.track({ name: 'identity_change_approved', input })
    return deps.encryption.saveIdentityApproval(userId)
  }
}
