import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type VerificationError
} from '@/application/ports/Encryption'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type TrackProfileOpened = (
  roomId: string,
  source:
    | 'author'
    | 'mention'
    | 'warning'
    | 'account_menu'
    | 'header_menu'
    | 'member',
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
  encryption: Pick<Encryption, 'fetchIdentityNeedsApproval'>
}): FetchIdentityNeedsApproval {
  return userId => deps.encryption.fetchIdentityNeedsApproval(userId)
}

export type ApproveIdentity = (
  userId: string,
  input: InputMethod
) => Promise<Result<VerificationError>>

/** The user accepts the new identity of a person: messages flow again. */
export function makeApproveIdentity(deps: {
  encryption: Pick<Encryption, 'saveIdentityApproval'>
  analytics: Analytics
}): ApproveIdentity {
  return (userId, input) =>
    tracked(
      deps.analytics,
      { name: 'identity_change_approved', input },
      () => deps.encryption.saveIdentityApproval(userId),
      errorCode => ({ name: 'identity_change_approve_failed', errorCode })
    )
}

/** Beyond this many members, a room shows no identity warning. */
// ponytail: checked one by one; a bulk crypto query if large rooms need it
const MAX_CHECKED_MEMBERS = 50

export type FetchIdentityWarnings = (
  roomId: string
) => Promise<readonly { userId: string; name: string }[]>

/**
 * The members of a room whose identity changed: the only trust a room shows,
 * because the user can act on it (accept, or verify again).
 */
export function makeFetchIdentityWarnings(deps: {
  roomManagement: RoomManagement
  encryption: Pick<Encryption, 'fetchIdentityNeedsApproval'>
}): FetchIdentityWarnings {
  return async roomId => {
    const members = await deps.roomManagement.fetchMembers(roomId)
    if (members.length > MAX_CHECKED_MEMBERS) return []
    const flagged = await Promise.all(
      members.map(async member =>
        (await deps.encryption.fetchIdentityNeedsApproval(member.userId))
          ? [{ userId: member.userId, name: member.name }]
          : []
      )
    )
    return flagged.flat()
  }
}
