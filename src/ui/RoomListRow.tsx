import { memo, useDeferredValue, type ReactElement } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type CallView } from '@/application/useCases/calls'
import {
  splitShownUnread,
  shownUnreadCount,
  type UnreadCount
} from '@/domain/readState'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { RoomRowPlace } from '@/ds/RoomRow/RoomRowAtRest'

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

export interface RoomListRowActions {
  open: (entry: RoomListEntry, voice: CallView | undefined) => void
  select: (roomId: string, isRange: boolean) => void
  left: (roomId: string) => void
  fold: (spaceId: string, isOpen: boolean) => void
  addTo: (spaceId: string, kind?: CreateKind) => void
  shareLink?: (roomId: string) => Promise<string | null>
}

const NOT_COUNTED: UnreadCount = { unreadCount: 0, mentionCount: 0 }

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

interface RoomListRowProps {
  entry: RoomListEntry
  depth: number
  isDense: boolean
  query: string
  time: string | undefined
  clock: ClockFormat
  detail?: string
  draft?: string
  isSelected: boolean
  isChecked?: boolean
  isAssistant?: boolean
  isOpen?: boolean
  roomCount?: number
  canCreateIn?: boolean
  voice?: CallView
  actions: RoomListRowActions
  testId?: string
  hasMenu?: boolean
}

// The rows far down a list come in a second render, which React interrupts for
// any input. Until then each keeps its place, at the height the browser counts
// for a row it has not drawn (D533).
export const RoomListRow = memo(function RoomListRow({
  isFar = false,
  ...props
}: RoomListRowProps & { isFar?: boolean }): ReactElement {
  const isDrawn = useDeferredValue(true, !isFar)
  if (isDrawn) return <DrawnRow {...props} />
  return (
    <RoomRowPlace
      depth={props.depth}
      isDense={props.isDense}
      selectId={props.entry.room.id}
    />
  )
})

function DrawnRow({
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
}: RoomListRowProps): ReactElement {
  const { t, lang } = useI18n()
  const { room } = entry
  const id = room.id
  const isGone = room.isPeerGone === true
  const name = isGone
    ? t('rooms.discussionWith', { name: roomLabel(entry) })
    : roomLabel(entry)
  const isVoice = room.isVoice === true
  const isSelecting = isChecked !== undefined
  const isSpaceRow = roomCount !== undefined
  const counted = isSpaceRow ? { unread: NOT_COUNTED } : entry
  const { mainCount, hasThreadReplies } = splitShownUnread(counted)
  const hasMention = counted.unread.mentionCount > 0
  const summary = isSpaceRow
    ? describeSpaceSummary(entry, roomCount, isOpen === false, t)
    : undefined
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
        counted.unread.isMarkedUnread && mainCount === 0 && !hasMention
          ? t('rooms.markedUnread')
          : t('rooms.unread', {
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
}
