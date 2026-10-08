import type { Room } from '@/domain/room'
import type { RoomKindBadge } from '@/ds/RoomRow/RoomRow'

/** The badge on the avatar of a room: space, voice, broadcast, direct or channel. */
export const roomBadgeKind = (room: Room): RoomKindBadge =>
  room.isSpace
    ? 'space'
    : room.isVoice
      ? 'voice'
      : room.kind === 'broadcast'
        ? 'broadcast'
        : room.kind === 'direct'
          ? 'direct'
          : 'channel'
