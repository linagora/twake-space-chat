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
