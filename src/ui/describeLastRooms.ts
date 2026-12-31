import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode
} from 'react'

import { keepLastRooms } from '@/app/lastRooms'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import {
  type LastRoom,
  type LastRooms,
  type LastRoomSection
} from '@/domain/lastRooms'
import { CAPPED_ROWS } from '@/ds/CappedList/CappedList'

import { RoomListRow } from './RoomListRow'
import { roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import { describeMute } from './roomRowText'
import { type useI18n } from './useI18n'

type Translate = ReturnType<typeof useI18n>['t']
type RowProps = Parameters<(typeof RoomListRow)['type']>[0]

/** A section of the room list as it is drawn. */
export interface DrawnSection {
  title?: string
  rows: readonly ReactNode[]
  isOpen?: boolean
  isCapped?: boolean
  keepRows?: number
}

/** The room list as it is drawn. */
export interface DrawnList extends Omit<LastRooms, 'sections'> {
  sections: readonly DrawnSection[]
}

const flag = (value: unknown): true | undefined => (value ? true : undefined)

function describeMarks(entry: RoomListEntry, t: Translate): Partial<LastRoom> {
  const { room } = entry
  return {
    isPeerGone: flag(room.isPeerGone),
    isEncrypted: flag(room.isEncrypted),
    hasAssistant: flag(room.hasAssistant),
    isPinned: flag(entry.tag === 'favourite'),
    mutedLabel: describeMute(entry, t),
    isBare: flag(
      room.isVoice === true || !(entry.lastReaction ?? entry.lastMessage)
    )
  }
}

function describeRow(row: RowProps, t: Translate): LastRoom {
  const { entry, depth, isAssistant, roomCount } = row
  const { room } = entry
  const name = roomLabel(entry)
  return {
    id: room.id,
    name: room.isPeerGone ? t('rooms.discussionWith', { name }) : name,
    depth,
    badge: isAssistant ? undefined : roomBadgeKind(room),
    avatarUrl: room.avatarUrl ?? undefined,
    roomCount,
    isHash: flag(depth > 0 && !room.isSpace && room.kind !== 'direct'),
    isAssistant: flag(isAssistant),
    ...describeMarks(entry, t)
  }
}

const isRow = (node: ReactElement): node is ReactElement<RowProps> =>
  node.type === RoomListRow

// The rows are read from what was drawn, so that the folds, the order and the
// tree of the spaces are those of the last screen, not a second way to sort.
function roomsUnder(nodes: ReactNode, t: Translate): LastRoom[] {
  return Children.toArray(nodes).flatMap(node => {
    if (!isValidElement<{ in?: boolean; children?: ReactNode }>(node)) return []
    if (isRow(node)) return [describeRow(node.props, t)]
    return node.props.in === false ? [] : roomsUnder(node.props.children, t)
  })
}

export function describeLastRooms(
  sections: readonly DrawnSection[],
  t: Translate
): LastRoomSection[] {
  return sections
    .filter(section => section.rows.length > 0)
    .map(({ title, rows, isOpen, isCapped, keepRows = 0 }) => {
      const shown = isCapped ? Math.max(CAPPED_ROWS, keepRows) : rows.length
      return {
        title,
        isOpen,
        hasMore: (isOpen !== false && shown < rows.length) || undefined,
        rooms: isOpen === false ? [] : roomsUnder(rows.slice(0, shown), t)
      }
    })
}

export function keepDrawnList(
  userId: string,
  drawn: DrawnList,
  t: Translate
): void {
  keepLastRooms(userId, {
    ...drawn,
    sections: describeLastRooms(drawn.sections, t)
  })
}
