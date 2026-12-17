import type { Room } from '@/domain/room'
import type { RoomKindBadge } from '@/ds/RoomRow/RoomRow'

/**
 * The badge on the avatar of a room (Figma): space, voice, forum, broadcast, a
 * channel open to anyone (a globe) or not (people); none for a direct one.
 */
export const roomBadgeKind = (room: Room): RoomKindBadge | undefined =>
  room.isSpace
    ? 'space'
    : room.isVoice
      ? 'voice'
      : room.isForum
        ? 'forum'
        : room.kind === 'broadcast'
          ? 'broadcast'
          : room.kind === 'direct'
            ? undefined
            : room.isOpenToAll
              ? 'public'
              : 'channel'
