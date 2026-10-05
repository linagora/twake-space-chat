import { EventTimeline, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type Message, type RoomInfo } from '@/domain/message'

import { readThreadSummaries } from './readThreadSummaries'

export function isMessage(event: MatrixEvent): boolean {
  return (
    event.getType() === 'm.room.message' &&
    !event.isRedacted() &&
    // A thread reply belongs to its thread, not to the main timeline; the
    // root of a thread stays in it (the SDK gives it its own id as root)
    (event.threadRootId === undefined || event.threadRootId === event.getId())
  )
}

function readText(event: MatrixEvent): string {
  const body: unknown = event.getContent().body
  return typeof body === 'string' ? body : ''
}

/** The messages of the main timeline, oldest first. */
export function readMessages(room: Room, userId: string): Message[] {
  const threads = new Map(
    readThreadSummaries(room, userId).map(thread => [thread.threadId, thread])
  )
  return room
    .getLiveTimeline()
    .getEvents()
    .filter(isMessage)
    .map(event => {
      const id = event.getId() ?? ''
      const senderId = event.getSender() ?? ''
      return {
        id,
        senderId,
        senderName: event.sender?.name ?? senderId,
        text: readText(event),
        sentAt: event.getTs(),
        isOwn: senderId === userId,
        isReadByOthers: room
          .getUsersReadUpTo(event)
          .some(readerId => readerId !== userId),
        thread: threads.get(id) ?? null
      }
    })
}

export function readRoomInfo(room: Room): RoomInfo {
  const topic: unknown = room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.getStateEvents('m.room.topic', '')
    ?.getContent().topic
  return {
    roomId: room.roomId,
    name: room.name,
    avatarUrl: room.getMxcAvatarUrl(),
    memberCount: room.getJoinedMemberCount(),
    description: typeof topic === 'string' && topic !== '' ? topic : null,
    shareAlias: room.getCanonicalAlias()
  }
}
