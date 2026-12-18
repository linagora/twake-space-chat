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

const MAX_CHECKED_MEMBERS = 50

export type FetchIdentityWarnings = (
  roomId: string
) => Promise<readonly { userId: string; name: string }[]>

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
