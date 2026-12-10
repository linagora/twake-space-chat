import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type RoomList } from '@/application/ports/RoomList'
import { type Result } from '@/domain/result'
import {
  nextEnd,
  type RoomNotificationPrefs
} from '@/domain/roomNotificationPrefs'

import { tracked } from './tracked'

export type FetchRoomNotificationPrefs = (
  roomId: string
) => Promise<RoomNotificationPrefs>

/**
 * « Advanced settings » of a room, read from its flags: for a room never set,
 * Desktop and Mobile on, the two others off. Used by:
 * RoomNotificationPrefsDialog.
 */
export function makeFetchRoomNotificationPrefs(deps: {
  roomList: Pick<RoomList, 'fetchRoomFlags'>
}): FetchRoomNotificationPrefs {
  return async roomId => {
    const flags = await deps.roomList.fetchRoomFlags(roomId)
    return {
      followAllThreads: flags.followAllThreads ?? false,
      badgeEveryMessage: flags.badgeEveryMessage ?? false,
      desktop: flags.desktop ?? true,
      mobile: flags.mobile ?? true,
      suppressRoomMention: flags.suppressRoomMention ?? false,
      ...(flags.muteUntil !== undefined && { muteUntil: flags.muteUntil })
    }
  }
}

export type SetRoomNotificationPrefs = (
  roomId: string,
  prefs: RoomNotificationPrefs,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/**
 * Saves the advanced settings of a room (Desktop, Mobile, « Follow every
 * thread », « Badge every new message »), tracked. The notification level of
 * the room is left as it is: Desktop and Mobile say where the room is told,
 * the badge counts messages. Used by: RoomNotificationPrefsDialog.
 */
export function makeSetRoomNotificationPrefs(deps: {
  roomList: Pick<RoomList, 'saveRoomNotificationPrefs'>
  analytics: Analytics
}): SetRoomNotificationPrefs {
  const { roomList, analytics } = deps
  return (roomId, prefs, input) =>
    tracked(
      analytics,
      {
        name: 'room_notification_prefs_changed',
        roomId,
        followAllThreads: prefs.followAllThreads,
        badgeEveryMessage: prefs.badgeEveryMessage,
        desktop: prefs.desktop,
        mobile: prefs.mobile,
        suppressRoomMention: prefs.suppressRoomMention,
        isTimedMute: prefs.muteUntil !== undefined,
        input
      },
      () => roomList.saveRoomNotificationPrefs(roomId, prefs),
      errorCode => ({
        name: 'room_notification_prefs_failed',
        roomId,
        errorCode
      })
    )
}

/**
 * Sets back to « All messages » the rooms whose timed mute ended at `now` or
 * before, and drops the end; answers those rooms. Run by any open client
 * and at start (LiveUpdates); a room already set back is not listed again.
 */
export function makeApplyExpiredMutes(deps: {
  roomList: Pick<
    RoomList,
    'fetchMuteEnds' | 'saveRoomNotificationPrefs' | 'fetchRoomFlags'
  >
  notificationRules: Pick<NotificationRules, 'saveNotificationLevel'>
}): (now: number) => Promise<string[]> {
  const { roomList, notificationRules } = deps
  return async now => {
    const over = Object.entries(await roomList.fetchMuteEnds())
      .filter(([, end]) => end <= now)
      .map(([roomId]) => roomId)
    const back: string[] = []
    for (const roomId of over) {
      const level = await notificationRules.saveNotificationLevel(roomId, 'all')
      if (level.ok && (await dropMuteEnd(roomList, roomId)).ok)
        back.push(roomId)
    }
    return back
  }
}

/**
 * The nearest end of a timed mute after `now`, epoch ms; null: none is
 * running. LiveUpdates sleeps until then.
 */
export function makeNextMuteEnd(deps: {
  roomList: Pick<RoomList, 'fetchMuteEnds'>
}): (now: number) => Promise<number | null> {
  return async now => nextEnd(await deps.roomList.fetchMuteEnds(), now)
}

/** The advanced settings of the room, without the end of a timed mute. */
export async function dropMuteEnd(
  roomList: Pick<RoomList, 'fetchRoomFlags' | 'saveRoomNotificationPrefs'>,
  roomId: string
): Promise<Result<RoomRequestError>> {
  const prefs = await makeFetchRoomNotificationPrefs({ roomList })(roomId)
  if (prefs.muteUntil === undefined) return { ok: true }
  const { muteUntil: _end, ...kept } = prefs
  return roomList.saveRoomNotificationPrefs(roomId, kept)
}
