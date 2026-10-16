import {
  MatrixEventEvent,
  RoomEvent,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import { describeEmote } from '@/domain/message'
import { type IncomingNotice } from '@/domain/notifications'
import { stripBidi } from '@/domain/text'

import { isMention, isShownMessage } from './isShownMessage'
import { readBody } from './readBody'

/** How old a live message may be and still be news (clock skew). */
const INCOMING_GRACE_MS = 10_000

/** Calls the listener for each new message of the other people. */
export function subscribeToIncoming(
  client: MatrixClient,
  directRoomIds: () => Set<string>,
  listener: (notice: IncomingNotice) => void
): () => void {
  const userId = client.getUserId() ?? ''
  // The first sync brings history as live events: older than the start
  // (with a margin for clocks), a message is not news
  const startedAt = Date.now() - INCOMING_GRACE_MS
  const onTimeline = (
    event: MatrixEvent,
    room: ClientRoom | undefined,
    toStartOfTimeline: boolean | undefined
  ): void => {
    if (!room || toStartOfTimeline || event.getTs() < startedAt) return
    const deliver = (): void => {
      if (!isShownMessage(event) || event.status !== null) return
      const senderId = event.getSender() ?? ''
      listener({
        roomId: room.roomId,
        roomName: room.name,
        messageId: event.getId() ?? '',
        senderName: stripBidi(event.sender?.name ?? senderId),
        text: event.isDecryptionFailure()
          ? ''
          : event.getContent().msgtype === 'm.emote'
            ? describeEmote(event.sender?.name ?? senderId, readBody(event))
            : readBody(event),
        isOwn: senderId === userId,
        isDirect: directRoomIds().has(room.roomId),
        isMention: isMention(event, userId)
      })
    }
    if (event.isBeingDecrypted() || event.shouldAttemptDecryption()) {
      event.once(MatrixEventEvent.Decrypted, deliver)
    } else {
      deliver()
    }
  }
  client.on(RoomEvent.Timeline, onTimeline)
  return () => {
    client.off(RoomEvent.Timeline, onTimeline)
  }
}
