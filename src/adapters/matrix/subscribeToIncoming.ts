import {
  MatrixEventEvent,
  RoomEvent,
  FeatureSupport,
  Thread,
  THREAD_RELATION_TYPE,
  ThreadEvent,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import { SILENT_KEY } from '@/domain/extensions'
import { describeEmote } from '@/domain/message'
import { type IncomingNotice } from '@/domain/notifications'
import { stripBidi } from '@/domain/text'
import {
  resolveThreadFollow,
  type ThreadFollow,
  type ThreadPref
} from '@/domain/threadFollow'

import { ASSISTANT_REQUEST_TYPE } from './assistantConsent'
import { isMention, isShownMessage } from './isShownMessage'
import { readBody } from './readBody'
import { isTakingPart } from './readThreadStates'

const INCOMING_GRACE_MS = 10_000

const THREAD_ROOT_WAIT_MS = 5_000

function whenThreadKnown(
  room: ClientRoom,
  event: MatrixEvent,
  userId: string,
  then: () => void
): void {
  const thread = event.isRelation(THREAD_RELATION_TYPE.name)
    ? room.getThread(event.getRelation()?.event_id ?? '')
    : null
  if (
    !thread ||
    thread.rootEvent ||
    Thread.hasServerSideSupport === FeatureSupport.None ||
    isTakingPart(thread, userId)
  ) {
    then()
    return
  }
  const done = (): void => {
    clearTimeout(timer)
    thread.off(ThreadEvent.Update, onUpdate)
    then()
  }
  const onUpdate = (): void => {
    if (thread.rootEvent) done()
  }
  const timer = setTimeout(done, THREAD_ROOT_WAIT_MS)
  thread.on(ThreadEvent.Update, onUpdate)
}

function threadOf(
  room: ClientRoom,
  event: MatrixEvent,
  userId: string,
  prefs: ReadonlyMap<string, ThreadPref>,
  followsAllThreads: boolean
): { thread?: ThreadFollow } {
  if (!event.isRelation(THREAD_RELATION_TYPE.name)) return {}
  const rootId = event.getRelation()?.event_id ?? ''
  const thread = room.getThread(rootId)
  const isOwnRoot = room.findEventById(rootId)?.getSender() === userId
  return {
    thread: resolveThreadFollow(
      isOwnRoot || (thread !== null && isTakingPart(thread, userId)),
      prefs.get(rootId),
      followsAllThreads
    )
  }
}

export function subscribeToIncoming(
  client: MatrixClient,
  directRoomIds: () => Set<string>,
  listener: (notice: IncomingNotice) => void,
  threadPrefs: (roomId: string) => ReadonlyMap<string, ThreadPref>,
  followsAllThreads: (roomId: string) => boolean = () => false
): () => void {
  const userId = client.getUserId() ?? ''
  const startedAt = Date.now() - INCOMING_GRACE_MS
  const onTimeline = (
    event: MatrixEvent,
    room: ClientRoom | undefined,
    toStartOfTimeline: boolean | undefined
  ): void => {
    if (!room || toStartOfTimeline || event.getTs() < startedAt) return
    const content = event.getContent()
    if (
      event.getType() === ASSISTANT_REQUEST_TYPE &&
      content.requested === true &&
      event.getStateKey() === event.getSender() &&
      event.status === null
    ) {
      const senderId = event.getSender() ?? ''
      listener({
        roomId: room.roomId,
        roomName: room.name,
        messageId: event.getId() ?? '',
        senderName: stripBidi(event.sender?.name ?? senderId),
        text: '',
        isOwn: senderId === userId,
        isDirect: directRoomIds().has(room.roomId),
        isMention: true,
        isAssistantRequest: true
      })
      return
    }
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
        isMention: isMention(room, event, userId),
        ...threadOf(
          room,
          event,
          userId,
          threadPrefs(room.roomId),
          followsAllThreads(room.roomId)
        ),
        ...(event.getContent()[SILENT_KEY] === true ? { isSilent: true } : {})
      })
    }
    const deliverKnown = (): void => {
      whenThreadKnown(room, event, userId, deliver)
    }
    if (event.isBeingDecrypted() || event.shouldAttemptDecryption()) {
      event.once(MatrixEventEvent.Decrypted, deliverKnown)
    } else {
      deliverKnown()
    }
  }
  client.on(RoomEvent.Timeline, onTimeline)
  return () => {
    client.off(RoomEvent.Timeline, onTimeline)
  }
}
