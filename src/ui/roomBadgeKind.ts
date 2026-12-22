import type { Room } from '@/domain/room'
import type { RoomKindBadge } from '@/ds/RoomRow/RoomRow'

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
