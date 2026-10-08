import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type CreateRoomResult } from '@/domain/roomManagement'

import { tracked } from './tracked'

export type OpenSupport = (
  input: InputMethod
) => Promise<CreateRoomResult<RoomManagementError>>

/**
 * The direct room with the support contact of the deployment (`support_contact`
 * of the well-known, D12): the existing one, or a new one. Asked by the user,
 * never made at sign-in.
 */
export function makeOpenSupport(deps: {
  supportContact: string
  roomManagement: RoomManagement
  analytics: Analytics
}): OpenSupport {
  const { supportContact, roomManagement, analytics } = deps
  return input =>
    tracked(
      analytics,
      { name: 'support_opened', input },
      () => roomManagement.saveDirectRoom(supportContact),
      errorCode => ({ name: 'support_open_failed', errorCode })
    )
}
