import {
  EventType,
  KnownMembership,
  RelationType,
  type MatrixClient
} from 'matrix-js-sdk'

import {
  type ActivityMention,
  type ActivityMissedCall,
  type ActivityReaction,
  type ActivityThread
} from '@/domain/activity'
import { type ThreadSummary } from '@/domain/thread'
import { type ThreadPref } from '@/domain/threadFollow'

import { readCallCover } from './callLines'
import { isMention, isShownMessage } from './isShownMessage'
import { displayNameOf, withAvatar } from './members'
import { toMessage } from './readMessages'
import { readThreadSummaries } from './readThreadSummaries'
import { threadOfReply } from './threadRoot'

export interface Activity {
  mentions: readonly ActivityMention[]
  threads: readonly ActivityThread[]
  reactions: readonly ActivityReaction[]
  missedCalls: readonly ActivityMissedCall[]
}

/** What happened to the user in every joined room. */
export function readActivity(
  client: MatrixClient,
  threadPrefs: (roomId: string) => Map<string, ThreadPref>,
  /** « Follow every thread » of a room: its threads are listed as followed. */
  followsAllThreads: (roomId: string) => boolean = () => false
): Activity {
  const userId = client.getUserId() ?? ''
  const rooms = client
    .getRooms()
    .filter(room => room.getMyMembership() === (KnownMembership.Join as string))
  // The shown messages of each room, main timeline and threads: one pass.
  // By id: the root of a thread is in the main timeline and in its thread
  const shown = rooms.map(room => ({
    room,
    events: [
      ...new Map(
        [
          ...room.getLiveTimeline().getEvents(),
          ...room.getThreads().flatMap(thread => thread.events)
        ].map(event => [event.getId(), event])
      ).values()
    ].filter(isShownMessage)
  }))
  const mentions = shown.flatMap(({ room, events }) =>
    events
      .filter(
        event => event.getSender() !== userId && isMention(room, event, userId)
      )
      .map(event => ({
        roomId: room.roomId,
        roomName: room.name,
        message: toMessage(event, room, userId, null),
        ...threadOfReply(event)
      }))
  )
  const threads = rooms.flatMap(room =>
    readThreadSummaries(
      room,
      userId,
      threadPrefs(room.roomId),
      followsAllThreads(room.roomId)
    ).map(thread => ({
      roomId: room.roomId,
      roomName: room.name,
      thread
    }))
  )
  const reactions = shown.flatMap(({ room, events }) =>
    events
      .filter(event => event.getSender() === userId)
      .flatMap(event =>
        [
          ...(room.relations
            .getChildEventsForEvent(
              event.getId() ?? '',
              RelationType.Annotation,
              EventType.Reaction
            )
            ?.getRelations() ?? [])
        ]
          .filter(
            reaction =>
              reaction.getSender() !== userId && !reaction.isRedacted()
          )
          .map(reaction => {
            const sender = reaction.getSender() ?? ''
            return {
              roomId: room.roomId,
              roomName: room.name,
              key: reaction.getRelation()?.key ?? '',
              senderId: sender,
              senderName: displayNameOf(room, sender),
              ...withAvatar(room.getMember(sender)?.getMxcAvatarUrl()),
              reactedAt: reaction.getTs(),
              message: toMessage(event, room, userId, null),
              ...threadOfReply(event)
            }
          })
      )
  )
  // A trusted call line carries the missed call: the row opens the line (D682)
  const missedCalls = rooms.flatMap(room =>
    [
      ...readCallCover(room, userId, room.getLiveTimeline().getEvents()).missed
    ].map(([target, { event, canCallBack }]) => {
      const sender = event.getSender() ?? ''
      return {
        roomId: room.roomId,
        roomName: room.name,
        eventId: target.getId() ?? '',
        callerId: sender,
        callerName: displayNameOf(room, sender),
        callerAvatarUrl: event.sender?.getMxcAvatarUrl() ?? null,
        calledAt: event.getTs(),
        canCallBack
      }
    })
  )
  return { mentions, threads, reactions, missedCalls }
}

/** The cards of the threads of one room. */
export function readRoomThreads(
  client: MatrixClient,
  roomId: string,
  prefs: ReadonlyMap<string, ThreadPref>
): ThreadSummary[] {
  const room = client.getRoom(roomId)
  const userId = client.getUserId()
  return room && userId ? readThreadSummaries(room, userId, prefs) : []
}
