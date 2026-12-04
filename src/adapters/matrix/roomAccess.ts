import {
  EventType,
  JoinRule,
  MatrixError,
  Visibility,
  type MatrixClient
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { type Result } from '@/domain/result'
import { PUBLIC_PAGE_STATE_TYPE } from '@/domain/room'
import { type JoinRuleChoice, type RoomAccess } from '@/domain/roomManagement'

import { attempt, viaFor } from './roomManagementSupport'

const JOIN_RULES: Record<JoinRuleChoice, JoinRule> = {
  invite: JoinRule.Invite,
  knock: JoinRule.Knock,
  public: JoinRule.Public
}

// « private » is reserved by the spec and behaves as invite
const isInvite = (rule?: JoinRule): boolean =>
  rule === JoinRule.Invite ||
  // oxlint-disable-next-line typescript/no-deprecated -- reserved, read as invite
  rule === JoinRule.Private

function toJoinRuleChoice(rule: JoinRule | undefined): RoomAccess['joinRule'] {
  if (isInvite(rule)) return 'invite'
  if (rule === JoinRule.Knock) return 'knock'
  if (rule === JoinRule.Public) return 'public'
  return 'other'
}

export async function readRoomAccess(
  client: MatrixClient,
  roomId: string
): Promise<RoomAccess> {
  // An unknown room gives undefined (« other »); a known one with no rule
  // gives the SDK default, invite
  const rule = client.getRoom(roomId)?.getJoinRule()
  // A directory that cannot be read counts as not listing the room
  const visibility = await client
    .getRoomDirectoryVisibility(roomId)
    // eslint-disable-next-line no-restricted-syntax -- expected: an unreadable directory shows the room as not listed
    .catch(() => ({ visibility: Visibility.Private }))
  return {
    joinRule: toJoinRuleChoice(rule),
    isListed: visibility.visibility === Visibility.Public
  }
}

export function changeRoomAccess(
  client: MatrixClient,
  roomId: string,
  change: { joinRule?: JoinRuleChoice; isListed?: boolean }
): Promise<Result<RoomManagementError>> {
  // The rule first, then the listing: a room is never listed under a rule
  // that was refused (D516)
  let isListing = false
  return attempt(async () => {
    if (change.joinRule !== undefined) {
      await client.sendStateEvent(
        roomId,
        EventType.RoomJoinRules,
        { join_rule: JOIN_RULES[change.joinRule] },
        ''
      )
    }
    if (change.isListed !== undefined) {
      isListing = true
      await client.setRoomDirectoryVisibility(
        roomId,
        change.isListed ? Visibility.Public : Visibility.Private
      )
    }
  }).then(result =>
    // A 403 here is the server refusing to list rooms (« Not allowed to
    // publish room »), not a missing right on the room: the join rule
    // above has its own `forbidden`
    !result.ok && result.error === 'forbidden' && isListing
      ? { ok: false, error: 'listing_refused' }
      : result
  )
}

export function changeRoomPublicPage(
  client: MatrixClient,
  roomId: string,
  enabled: boolean
): Promise<Result<RoomManagementError>> {
  const visibility = enabled ? Visibility.Public : Visibility.Private
  // The page and the room directory go together (D388). Turned on, the room
  // is listed first; turned off, the page goes first: a failure halfway
  // never leaves a page on a room out of the directory
  return attempt(async () => {
    if (enabled) await client.setRoomDirectoryVisibility(roomId, visibility)
    await client.sendStateEvent(roomId, PUBLIC_PAGE_STATE_TYPE, { enabled }, '')
    if (!enabled) await client.setRoomDirectoryVisibility(roomId, visibility)
  })
}

export async function joinRoom(
  client: MatrixClient,
  roomIdOrAlias: string,
  via: readonly string[]
): Promise<Result<RoomManagementError>> {
  return attempt(() =>
    client
      .joinRoom(roomIdOrAlias, {
        viaServers: viaFor(roomIdOrAlias, client.getDomain(), via)
      })
      .catch((error: unknown) => {
        // Synapse answers 502 « Failed to make_join » for a room nobody is
        // left in: there is no one to join it through
        throw error instanceof MatrixError && error.httpStatus === 502
          ? new MatrixError({ errcode: 'M_NOT_FOUND' }, 404)
          : error
      })
  )
}

export function knockRoom(
  client: MatrixClient,
  roomIdOrAlias: string
): Promise<Result<RoomManagementError>> {
  return attempt(() =>
    client.knockRoom(roomIdOrAlias, {
      viaServers: viaFor(roomIdOrAlias, client.getDomain())
    })
  )
}
