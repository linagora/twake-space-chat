import { memo, type ReactElement } from 'react'

import { Icon, Plus } from '@linagora/twake-icons'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type CallView } from '@/application/useCases/calls'
import { shownUnreadCount } from '@/domain/readState'
import { IconAction } from '@/ds/IconAction/IconAction'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'

import { DeferredAvatar } from './DeferredAvatar'
import { RoomRowMenu } from './RoomRowMenu'
import { VoiceParticipants } from './VoiceRooms'
import { type ClockFormat } from './displayPreferences'
import { roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import { describeLastMessage, describeMute } from './roomRowText'
import { useI18n } from './useI18n'

/** What a row asks of its list, by room. */
export interface RoomListRowActions {
  open: (entry: RoomListEntry, voice: CallView | undefined) => void
  select: (roomId: string, isRange: boolean) => void
  left: (roomId: string) => void
  fold: (spaceId: string, isOpen: boolean) => void
  /**
   * The « + » of a space: its Create page. Still named after the subspace it
   * once made, as its specs call it (2026-11-25).
   */
  addSubspace: (spaceId: string) => void
}

export const RoomListRow = memo(function RoomListRow({
  entry,
  depth,
  isDense,
  query,
  time,
  clock,
  detail,
  isSelected,
  isChecked,
  isAssistant = false,
  isOpen,
  canAddSubspace = false,
  voice,
  actions
}: {
  entry: RoomListEntry
  depth: number
  isDense: boolean
  query: string
  time: string | undefined
  clock: ClockFormat
  /** Who is typing, the draft, or the space of a favourite. */
  detail: string | undefined
  isSelected: boolean
  /** Ticked in the selection mode; undefined out of it. */
  isChecked?: boolean
  isAssistant?: boolean
  /** A space with rooms under it: whether they show. */
  isOpen?: boolean
  canAddSubspace?: boolean
  voice?: CallView
  actions: RoomListRowActions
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
  const unreadCount = shownUnreadCount(entry)
  return (
    <RoomRow
      data-testid="room-row"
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
      unreadCount={unreadCount}
      hasMention={entry.unread.mentionCount > 0}
      isMarkedUnread={entry.unread.isMarkedUnread}
      unreadLabel={
        // The dot of a room marked unread, nothing counted (D615)
        entry.unread.isMarkedUnread && unreadCount === 0
          ? t('rooms.markedUnread')
          : t('rooms.unread', { smart_count: unreadCount })
      }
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
        ) : undefined
      }
      menu={
        isSelecting ? undefined : (
          <RoomRowMenu
            entry={entry}
            onSelect={() => {
              actions.select(id, false)
            }}
            onLeft={() => {
              actions.left(id)
            }}
          />
        )
      }
      selection={isSelecting ? { isChecked } : undefined}
      selectId={id}
      onSelect={isRange => {
        actions.select(id, isRange)
      }}
      action={
        // The Create page of a space, left of its menu, for whoever may add
        // a room to it (`m.space.child`): never a refusal at the end
        canAddSubspace ? (
          <IconAction
            size="small"
            label={t('rooms.addTo', { name: room.name || id })}
            data-testid="add-subspace"
            onClick={() => {
              actions.addSubspace(id)
            }}
          >
            <Icon icon={Plus} size={14} />
          </IconAction>
        ) : undefined
      }
      detail={detail}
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
