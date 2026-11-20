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

/** How old a live message may be and still be news (clock skew). */
const INCOMING_GRACE_MS = 10_000

/** How long a new thread may take to read its root. */
const THREAD_ROOT_WAIT_MS = 5_000

/**
 * Runs `then` once the follow of the thread of a reply can be read. The SDK
 * tells the first reply of a thread it does not hold before it fetches the
 * root, which says whether the user took part (`current_user_participated`):
 * until then a thread the user replied in before a reload reads as
 * unfollowed. Past the cap, what is known decides.
 */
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
  // ponytail: a wait still running when the subscription stops still tells
  // its notice, 5 s at most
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

/** A reply in a thread: whether the user follows it, as its unread count. */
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
  // The first reply may come before the SDK knows the root of its thread
  const isOwnRoot = room.findEventById(rootId)?.getSender() === userId
  return {
    thread: resolveThreadFollow(
      isOwnRoot || (thread !== null && isTakingPart(thread, userId)),
      prefs.get(rootId),
      followsAllThreads
    )
  }
}

/** Calls the listener for each new message of the other people. */
export function subscribeToIncoming(
  client: MatrixClient,
  directRoomIds: () => Set<string>,
  listener: (notice: IncomingNotice) => void,
  /** By thread id: what the user chose for the threads of a room (D60). */
  threadPrefs: (roomId: string) => ReadonlyMap<string, ThreadPref>,
  /** « Follow every thread » of a room: its threads ring as followed ones. */
  followsAllThreads: (roomId: string) => boolean = () => false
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
    // A state event no push rule of Synapse tells: it asks the other members
    // for a yes (D132), so it reaches them as a mention, with no text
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
