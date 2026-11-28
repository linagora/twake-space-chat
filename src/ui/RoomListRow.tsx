import { memo, type ReactElement } from 'react'

import { Icon, Plus } from '@linagora/twake-icons'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type CallView } from '@/application/useCases/calls'
import { splitShownUnread, shownUnreadCount } from '@/domain/readState'
import { IconAction } from '@/ds/IconAction/IconAction'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'

import { DeferredAvatar } from './DeferredAvatar'
import { RoomRowMenu } from './RoomRowMenu'
import { VoiceParticipants } from './VoiceRooms'
import { type CreateKind } from './createPath'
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
   * The « + » of a space: its Create page, to add a room to it; with a kind,
   * the creation of that kind in it (« Create a group in » of its menu).
   */
  addTo: (spaceId: string, kind?: CreateKind) => void
  /**
   * The share link of a room (D162), read when its menu opens; null for a
   * room unknown. Absent, the menu has no « Copy link ».
   */
  shareLink?: (roomId: string) => Promise<string | null>
}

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
  canAddTo = false,
  canCreateIn = false,
  voice,
  actions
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
  canAddTo?: boolean
  /** A space the user may add a room to, its « + » shown or not. */
  canCreateIn?: boolean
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
  const { mainCount, hasThreadReplies } = splitShownUnread(entry)
  const hasMention = entry.unread.mentionCount > 0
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
      unreadCount={mainCount}
      threadLabel={hasThreadReplies ? t('rooms.unreadThreads') : undefined}
      hasMention={hasMention}
      isMarkedUnread={entry.unread.isMarkedUnread}
      unreadLabel={
        // The dot of a room marked unread, nothing counted (D615)
        entry.unread.isMarkedUnread && mainCount === 0 && !hasMention
          ? t('rooms.markedUnread')
          : // « @ » says what waits, replies included
            t('rooms.unread', {
              smart_count: hasMention ? shownUnreadCount(entry) : mainCount
            })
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
      action={
        // The Create page of a space, left of its menu, for whoever may add
        // a room to it (`m.space.child`): never a refusal at the end
        canAddTo ? (
          <IconAction
            size="small"
            label={t('rooms.addTo', { name: room.name || id })}
            data-testid="add-to"
            onClick={() => {
              actions.addTo(id)
            }}
          >
            <Icon icon={Plus} size={14} />
          </IconAction>
        ) : undefined
      }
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
