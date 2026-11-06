import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type RoomEvent } from '@/domain/roomLine'
import { stripBidi } from '@/domain/text'

import { spaceBridgeOf } from './MatrixRoomManagement'
import { mainEventsOf } from './mainTimeline'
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

/** The new name of a renaming; the first name is part of the creation. */
function renamedTo(event: MatrixEvent): string | null {
  const name: unknown = event.getContent().name
  const isNamed = event.getPrevContent().name !== undefined
  return isNamed && typeof name === 'string' && name !== ''
    ? stripBidi(name)
    : null
}

/** The line of one state event, null when it draws none. */
function toRoomEvent(
  room: Room,
  event: MatrixEvent,
  stateKey: string
): RoomEvent | null {
  const actorId = event.getSender() ?? ''
  const base = {
    id: event.getId() ?? '',
    at: event.getTs(),
    actorId,
    actorName: stripBidi(displayNameOf(room, actorId))
  }
  const type = event.getType()
  if (type === 'm.room.create') return { ...base, kind: 'created' }
  if (type === 'm.room.name') {
    const name = renamedTo(event)
    return name === null ? null : { ...base, kind: 'renamed', name }
  }
  if (type !== 'm.room.member') return null
  const kind = memberKind(event)
  return kind
    ? {
        ...base,
        kind,
        targetId: stateKey,
        targetName: stripBidi(displayNameOf(room, stateKey))
      }
    : null
}

/**
 * The creation, the renamings and the changes of members the main timeline
 * holds, oldest first (UX-1). Reads the events already loaded, nothing more.
 * None for the bridge of Twake Space, whatever its name in this deployment.
 */
export function readRoomEvents(
  room: Room,
  events: readonly MatrixEvent[] = mainEventsOf(room)
): RoomEvent[] {
  const bridge = spaceBridgeOf(room)
  return events.flatMap(event => {
    const stateKey = event.getStateKey()
    if (stateKey === undefined || event.isRedacted()) return []
    if (event.getSender() === bridge || stateKey === bridge) return []
    const line = toRoomEvent(room, event, stateKey)
    return line ? [line] : []
  })
}
