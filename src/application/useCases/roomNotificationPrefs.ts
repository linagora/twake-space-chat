import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import { type Result } from '@/domain/result'
import { type RoomNotificationPrefs } from '@/domain/roomNotificationPrefs'

import { tracked } from './tracked'

export type FetchRoomNotificationPrefs = (
  roomId: string
) => Promise<RoomNotificationPrefs>

/**
 * « Advanced settings » of a room, read from its flags: both off for a room
 * never set. Used by: RoomNotificationPrefsDialog.
 */
export function makeFetchRoomNotificationPrefs(deps: {
  roomList: Pick<RoomList, 'fetchRoomFlags'>
}): FetchRoomNotificationPrefs {
  return async roomId => {
    const flags = await deps.roomList.fetchRoomFlags(roomId)
    return {
      followAllThreads: flags.followAllThreads ?? false,
      badgeEveryMessage: flags.badgeEveryMessage ?? false
    }
  }
}

export type SetRoomNotificationPrefs = (
  roomId: string,
  prefs: RoomNotificationPrefs,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/**
 * Saves « Follow every thread » and « Badge every new message » of a room,
 * tracked. The notification level of the room is left as it is: the badge
 * counts messages, it never notifies. Used by: RoomNotificationPrefsDialog.
 */
export function makeSetRoomNotificationPrefs(deps: {
  roomList: Pick<RoomList, 'saveRoomNotificationPrefs'>
  analytics: Analytics
}): SetRoomNotificationPrefs {
  const { roomList, analytics } = deps
  return (roomId, prefs, input) =>
    tracked(
      analytics,
      { name: 'room_notification_prefs_changed', roomId, ...prefs, input },
      () => roomList.saveRoomNotificationPrefs(roomId, prefs),
      errorCode => ({
        name: 'room_notification_prefs_failed',
        roomId,
        errorCode
      })
    )
}
