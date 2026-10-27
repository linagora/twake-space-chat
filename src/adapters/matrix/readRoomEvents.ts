import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type RoomEvent } from '@/domain/roomLine'
import { stripBidi } from '@/domain/text'

import { displayNameOf } from './members'

/** What a membership event changed, null for a new picture or name. */
function memberKind(event: MatrixEvent): RoomEvent['kind'] | null {
  const membership: unknown = event.getContent().membership
  const before: unknown = event.getPrevContent().membership
  const isSelf = event.getSender() === event.getStateKey()
  if (membership === 'invite') return 'invited'
  if (membership === 'join') return before === 'join' ? null : 'joined'
  if (membership !== 'leave') return null
  // A refused invitation or a lifted ban is no leaving; an invitation
  // withdrawn by someone else is a removal
  if (before === 'ban' || (before === 'invite' && isSelf)) return null
  return isSelf ? 'left' : 'removed'
}

/**
 * The creation, the renamings and the changes of members the main timeline
 * holds, oldest first (UX-1). Reads the events already loaded, nothing more.
 */
export function readRoomEvents(room: Room): RoomEvent[] {
  const events: RoomEvent[] = []
  for (const event of room.getLiveTimeline().getEvents()) {
    const type = event.getType()
    const stateKey = event.getStateKey()
    if (stateKey === undefined || event.isRedacted()) continue
    const actorId = event.getSender() ?? ''
    const base = {
      id: event.getId() ?? '',
      at: event.getTs(),
      actorId,
      actorName: stripBidi(displayNameOf(room, actorId))
    }
    if (type === 'm.room.create') {
      events.push({ ...base, kind: 'created' })
    } else if (type === 'm.room.name') {
      const name: unknown = event.getContent().name
      // The first name is part of the creation
      const isNamed = event.getPrevContent().name !== undefined
      if (isNamed && typeof name === 'string' && name !== '') {
        events.push({ ...base, kind: 'renamed', name: stripBidi(name) })
      }
    } else if (type === 'm.room.member') {
      const kind = memberKind(event)
      if (kind) {
        events.push({
          ...base,
          kind,
          targetId: stateKey,
          targetName: stripBidi(displayNameOf(room, stateKey))
        })
      }
    }
  }
  return events
}
