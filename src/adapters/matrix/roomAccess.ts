import {
  EventType,
  JoinRule,
  MatrixError,
  Visibility,
  type MatrixClient
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { expected } from '@/domain/expected'
import { type Result } from '@/domain/result'
import { PUBLIC_PAGE_STATE_TYPE } from '@/domain/room'
import { type JoinRuleChoice, type RoomAccess } from '@/domain/roomManagement'

import { attempt, viaFor } from './roomManagementSupport'

const JOIN_RULES: Record<JoinRuleChoice, JoinRule> = {
  invite: JoinRule.Invite,
  knock: JoinRule.Knock,
  public: JoinRule.Public
}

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
  const rule = client.getRoom(roomId)?.getJoinRule()
  const visibility = await client.getRoomDirectoryVisibility(roomId).catch(
    expected('an unreadable directory shows the room as not listed', {
      visibility: Visibility.Private
    })
  )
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
  return attempt(() =>
    client.sendStateEvent(roomId, PUBLIC_PAGE_STATE_TYPE, { enabled }, '')
  )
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
