import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { ignoreExpected } from '@/domain/expected'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { hasMeetingUid } from '@/domain/meetingFields'
import { type Result } from '@/domain/result'
import { type RoomMeetings } from '@/domain/roomMeetings'

import { tracked } from './tracked'

type Repository = Pick<
  ChatRepository,
  | 'fetchRoomMeetings'
  | 'saveNewRoomMeeting'
  | 'saveRoomMeeting'
  | 'saveMeetingShared'
  | 'saveMeetingRemoved'
  | 'saveMeetingLevel'
>

/**
 * The meetings associated with a room (lot 3 of Meetings in Chat), shown in
 * its info pane: a new one from the form of Twake Calendar, a card already in
 * the room, sent again, taken out.
 */
export function makeRoomMeetings({
  chatRepository,
  analytics
}: {
  chatRepository: Repository
  analytics: Analytics
}): {
  fetchRoomMeetings: (roomId: string) => Promise<RoomMeetings>
  /**
   * The meeting Calendar created, or the event the user picked there, goes to
   * the room as its card, associated. A picked event whose uid is already
   * that of a meeting of the room is refused (`already_associated`): nothing
   * is sent, kept or tracked; a read of the meetings that fails is a failure.
   */
  associateNewMeeting: (
    roomId: string,
    text: string,
    meeting: AnnouncedMeeting,
    input: InputMethod,
    source?: 'new' | 'picked'
  ) => Promise<Result<SendMessageError | 'already_associated'>>
  /** The meeting of a card of the room, associated; nothing is sent. */
  associateMeeting: (
    roomId: string,
    messageId: string,
    input: InputMethod
  ) => Promise<Result<RoomRequestError>>
  shareMeeting: (
    roomId: string,
    id: string,
    input: InputMethod
  ) => Promise<Result<SendMessageError>>
  removeMeeting: (
    roomId: string,
    id: string,
    input: InputMethod
  ) => Promise<Result<RoomRequestError>>
  /** Opens the meetings of the room to its admins; never fails. */
  openMeetingsToAdmins: (roomId: string) => Promise<void>
} {
  const associateFailed = (roomId: string) => (errorCode: string) => ({
    name: 'meeting_associate_failed' as const,
    roomId,
    errorCode
  })
  // A picked event already in the room: nothing is sent, kept or tracked
  const isInRoom = async (
    roomId: string,
    meeting: AnnouncedMeeting
  ): Promise<boolean | null> => {
    try {
      const { meetings } = await chatRepository.fetchRoomMeetings(roomId)
      return hasMeetingUid(meetings, meeting.uid)
    } catch {
      return null
    }
  }
  return {
    fetchRoomMeetings: roomId => chatRepository.fetchRoomMeetings(roomId),
    associateNewMeeting: async (
      roomId,
      text,
      meeting,
      input,
      source = 'new'
    ) => {
      if (source === 'picked') {
        const isIn = await isInRoom(roomId, meeting)
        if (isIn === null) {
          analytics.track(associateFailed(roomId)('request_failed'))
          return { ok: false, error: 'request_failed' }
        }
        if (isIn) return { ok: false, error: 'already_associated' }
      }
      return tracked(
        analytics,
        { name: 'meeting_associated', roomId, source, input },
        () => chatRepository.saveNewRoomMeeting(roomId, text, meeting),
        associateFailed(roomId)
      )
    },
    associateMeeting: (roomId, messageId, input) =>
      tracked(
        analytics,
        { name: 'meeting_associated', roomId, source: 'card', input },
        () => chatRepository.saveRoomMeeting(roomId, messageId),
        associateFailed(roomId)
      ),
    shareMeeting: (roomId, id, input) =>
      tracked(
        analytics,
        { name: 'meeting_shared_again', roomId, input },
        () => chatRepository.saveMeetingShared(roomId, id),
        errorCode => ({ name: 'meeting_share_failed', roomId, errorCode })
      ),
    removeMeeting: (roomId, id, input) =>
      tracked(
        analytics,
        { name: 'meeting_removed', roomId, input },
        () => chatRepository.saveMeetingRemoved(roomId, id),
        errorCode => ({ name: 'meeting_remove_failed', roomId, errorCode })
      ),
    openMeetingsToAdmins: async roomId => {
      try {
        await chatRepository.saveMeetingLevel(roomId)
      } catch (error) {
        ignoreExpected(error, 'best effort, opening the room never fails')
        return
      }
    }
  }
}
