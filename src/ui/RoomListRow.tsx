import { memo, type ReactElement } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type CallView } from '@/application/useCases/calls'
import {
  splitShownUnread,
  shownUnreadCount,
  type UnreadCount
} from '@/domain/readState'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'

import { DeferredAvatar } from './DeferredAvatar'
import { RoomRowMenu } from './RoomRowMenu'
import { StatusEmoji } from './StatusEmoji'
import { VoiceParticipants } from './VoiceRooms'
import { type CreateKind } from './createPath'
import { type ClockFormat } from './displayPreferences'
import { roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import {
  describeLastMessage,
  describeMute,
  describeSpaceSummary
} from './roomRowText'
import { useI18n } from './useI18n'

/** What a row asks of its list, by room. */
export interface RoomListRowActions {
  open: (entry: RoomListEntry, voice: CallView | undefined) => void
  select: (roomId: string, isRange: boolean) => void
  left: (roomId: string) => void
  fold: (spaceId: string, isOpen: boolean) => void
  /**
   * « Add a room » of a space: its Create page, to add a room to it; with a
   * kind, the creation of that kind in it (« New group » of its menu).
   */
  addTo: (spaceId: string, kind?: CreateKind) => void
  /**
   * The share link of a room (D162), read when its menu opens; null for a
   * room unknown. Absent, the menu has no « Copy link ».
   */
  shareLink?: (roomId: string) => Promise<string | null>
}

/** A space row counts nothing itself: its summary tells the unread. */
const NOT_COUNTED: UnreadCount = { unreadCount: 0, mentionCount: 0 }

/**
 * The avatar of a space, its initials, or of a room of a space, « # »
 * (twake-on-matrix#3855), round as every other avatar (2026-11-29, reverses
 * the rounded squares of D852); undefined for any other room, which keeps
 * the initials of RoomRow.
 */
function spaceAvatar(
  entry: RoomListEntry,
  name: string,
  depth: number,
  isDense: boolean
): ReactElement | undefined {
  const { room } = entry
  const isRoomOfSpace = depth > 0 && !room.isSpace && room.kind !== 'direct'
  if (!room.isSpace && !isRoomOfSpace) return undefined
  return (
    <NameAvatar
      name={name}
      size={roomAvatarSize(depth, isDense)}
      initials={isRoomOfSpace ? '#' : undefined}
    />
  )
}

/**
 * A room of the room list, drawn by `RoomRow`: its name, last message, time,
 * unread and menu. The row of a space (`roomCount` given) shows its summary
 * in their place: no time, no badge (twake-on-matrix#3855). Memoised: the
 * list hands it primitives and one stable `actions` object, so a row draws
 * again only when what it shows changed.
 *
 * Used by: RoomList, SpaceChannels.
 */
export const RoomListRow = memo(function RoomListRow({
  entry,
  depth,
  isDense,
  query,
  time,
  clock,
  detail,
  draft,
  isSelected,
  isChecked,
  isAssistant = false,
  isOpen,
  roomCount,
  canCreateIn = false,
  voice,
  actions,
  testId = 'room-row',
  hasMenu = true
}: {
  entry: RoomListEntry
  depth: number
  isDense: boolean
  query: string
  time: string | undefined
  clock: ClockFormat
  /** Who is typing, or the space of a favourite. */
  detail?: string
  /** The text of a draft, when nothing in `detail`: shown with its label. */
  draft?: string
  isSelected: boolean
  /** Ticked in the selection mode; undefined out of it. */
  isChecked?: boolean
  isAssistant?: boolean
  /** A space with rooms under it: whether they show. */
  isOpen?: boolean
  /** The row of a space: how many rows it holds under it. */
  roomCount?: number
  /** A space the user may add a room to: « New group » in its menu. */
  canCreateIn?: boolean
  voice?: CallView
  actions: RoomListRowActions
  /** The test id of the row: the page of a space names its own. */
  testId?: string
  /** False where the actions of the room list have no place (a space page). */
  hasMenu?: boolean
}): ReactElement {
  const { t, lang } = useI18n()
  const { room } = entry
  const id = room.id
  const isGone = room.isPeerGone === true
  const name = isGone
    ? t('rooms.discussionWith', { name: roomLabel(entry) })
    : roomLabel(entry)
  // A voice room: its row joins and leaves the call, and shows who is in it
  const isVoice = room.isVoice === true
  const isSelecting = isChecked !== undefined
  const isSpaceRow = roomCount !== undefined
  const counted = isSpaceRow ? { unread: NOT_COUNTED } : entry
  const { mainCount, hasThreadReplies } = splitShownUnread(counted)
  const hasMention = counted.unread.mentionCount > 0
  const summary = isSpaceRow
    ? describeSpaceSummary(entry, roomCount, isOpen === false, t)
    : undefined
  // Bold: something waiting (#3855). A space only when folded and its
  // summary says so (« · N unread » or « @ »): open, its rooms carry it
  const isNameBold = summary
    ? summary.unread !== undefined || summary.mention !== undefined
    : depth > 0 && (mainCount > 0 || hasMention)
  return (
    <RoomRow
      data-testid={testId}
      name={name}
      query={query}
      time={time}
      isDense={isDense}
      {...describeLastMessage(entry, t, lang, clock)}
      mutedLabel={describeMute(entry, t)}
      pinnedLabel={entry.tag === 'favourite' ? t('rooms.pinned') : undefined}
      encryptedLabel={
        room.isEncrypted === true ? t('rooms.encrypted') : undefined
      }
      assistantLabel={
        room.hasAssistant === true ? t('rooms.hasAssistant') : undefined
      }
      unreadCount={mainCount}
      threadLabel={hasThreadReplies ? t('rooms.unreadThreads') : undefined}
      hasMention={hasMention}
      isMarkedUnread={counted.unread.isMarkedUnread}
      unreadLabel={
        // The dot of a room marked unread, nothing counted (D615)
        counted.unread.isMarkedUnread && mainCount === 0 && !hasMention
          ? t('rooms.markedUnread')
          : // « @ » says what waits, replies included
            t('rooms.unread', {
              smart_count: hasMention ? shownUnreadCount(counted) : mainCount
            })
      }
      isNameBold={isNameBold}
      nameMark={
        room.kind === 'direct' && room.directUserId ? (
          <StatusEmoji
            userId={room.directUserId}
            data-testid="row-status-emoji"
          />
        ) : null
      }
      summary={summary}
      isSelected={isSelected}
      kind={isAssistant ? undefined : roomBadgeKind(room)}
      avatar={
        isAssistant ||
        isGone ||
        room.avatarUrl ||
        (room.kind === 'direct' && room.directUserId) ? (
          <DeferredAvatar
            name={name}
            mxcUrl={room.avatarUrl ?? null}
            size={roomAvatarSize(depth, isDense)}
            isAssistant={isAssistant}
            isGone={isGone}
            presenceOf={room.kind === 'direct' ? room.directUserId : null}
          />
        ) : (
          spaceAvatar(entry, name, depth, isDense)
        )
      }
      menu={
        isSelecting || !hasMenu ? undefined : (
          <RoomRowMenu
            entry={entry}
            onSelect={() => {
              actions.select(id, false)
            }}
            onLeft={() => {
              actions.left(id)
            }}
            loadShareLink={actions.shareLink}
            onCreateGroup={
              canCreateIn
                ? () => {
                    actions.addTo(id, 'group')
                  }
                : undefined
            }
          />
        )
      }
      selection={isSelecting ? { isChecked } : undefined}
      selectId={id}
      onSelect={isRange => {
        actions.select(id, isRange)
      }}
      detail={detail}
      draft={
        draft === undefined
          ? undefined
          : { label: t('rooms.draft'), text: draft }
      }
      depth={depth}
      expander={
        isOpen === undefined
          ? undefined
          : {
              isOpen,
              label: t(isOpen ? 'rooms.fold' : 'rooms.unfold', {
                name: room.name || id
              }),
              onToggle: () => {
                actions.fold(id, isOpen)
              }
            }
      }
      participants={
        isVoice ? (
          <VoiceParticipants
            roomId={id}
            userIds={voice?.members.map(member => member.userId) ?? []}
          />
        ) : undefined
      }
      isPressed={isVoice ? voice?.isJoined === true : undefined}
      onOpen={() => {
        actions.open(entry, voice)
      }}
    />
  )
})
