import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Icon, Peoples } from '@linagora/twake-icons'
import { Button, ListItem, ListItemText } from '@linagora/twake-mui'

import { type SpaceChild } from '@/domain/roomManagement'
import { useDense } from '@/ds/Density/Density'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { JoinableChannel, SpaceSection } from '@/ds/SpaceCard/SpaceSection'
import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

import { PersonAvatar } from './PersonAvatar'
import { RoomListRow, type RoomListRowActions } from './RoomListRow'
import { useChatApp } from './chatAppContext'
import { createPath } from './createPath'
import { useDisplayPreferences } from './displayPreferences'
import { chatKeys, roomListQuery } from './queries'
import { describeTime } from './roomRowText'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

/** The channel names of a row: one line cut by an ellipsis, as the room list. */
const nameSlot = (name: string): object => ({
  className: capitalisedName(name),
  noWrap: true,
  title: name,
  sx: { fontSize: rem(14), fontWeight: 500 }
})

/**
 * The channels of a space as two lists: the ones the user is in, drawn as the
 * rows of the room list (last message, time, unread), and the ones to join,
 * with their topic and a « Join » button. A joined channel the room list does
 * not know yet is a name and an avatar.
 *
 * The room data is the one `roomListQuery` already holds: no fetch per row.
 * Used by: SpaceLanding (the info panel keeps SpaceChannels).
 */
export function SpaceChannelLists({
  spaceId,
  channels,
  canAddChildren
}: {
  spaceId: string
  channels: readonly SpaceChild[]
  canAddChildren: boolean
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const display = useDisplayPreferences()
  const isDense = useDense()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const joined = channels.filter(child => child.isJoined)
  const toJoin = channels.filter(child => !child.isJoined && child.isJoinable)
  const open = (roomId: string): void => {
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
  }
  // Only « open » has a place here: the rows have no menu, no selection
  const actions: RoomListRowActions = {
    open: entry => {
      open(entry.room.id)
    },
    select: () => undefined,
    left: () => undefined,
    fold: () => undefined,
    addTo: () => undefined
  }
  const join = async (roomId: string): Promise<void> => {
    const result = await app.rooms.joinRoom(roomId, 'pointer')
    if (!result.ok) {
      showActionFailed(t, result.error)
      return
    }
    void queryClient.invalidateQueries({
      queryKey: chatKeys.spaceChildren(accountKey, spaceId)
    })
    open(roomId)
  }
  return (
    <>
      {joined.length > 0 || canAddChildren ? (
        <SpaceSection
          data-testid="space-channels"
          title={t('space.channels.joined', { smart_count: joined.length })}
          action={
            canAddChildren ? (
              <Button
                variant="outlined"
                size="small"
                startIcon={<Icon icon={Peoples} size={16} />}
                data-testid="space-create-channel"
                onClick={() => {
                  void navigate(
                    createPath('group', pathname, { parent: spaceId })
                  )
                }}
              >
                {t('create.new.group')}
              </Button>
            ) : null
          }
        >
          {joined.map(child => {
            const entry = entries.find(e => e.room.id === child.roomId)
            return entry ? (
              <RoomListRow
                key={child.roomId}
                testId="space-channel"
                hasMenu={false}
                entry={entry}
                depth={0}
                isDense={isDense}
                query=""
                time={describeTime(entry, lang, display.clock)}
                clock={display.clock}
                isSelected={false}
                actions={actions}
              />
            ) : (
              <ListItem key={child.roomId} disablePadding>
                <ListRowButton
                  data-testid="space-channel"
                  onClick={() => {
                    open(child.roomId)
                  }}
                >
                  <PersonAvatar
                    name={child.name}
                    mxcUrl={child.avatarUrl}
                    size={roomAvatarSize(0, isDense)}
                  />
                  <ListItemText
                    primary={child.name}
                    slotProps={{ primary: nameSlot(child.name) }}
                  />
                </ListRowButton>
              </ListItem>
            )
          })}
        </SpaceSection>
      ) : null}
      {toJoin.length > 0 ? (
        <SpaceSection
          data-testid="space-joinable"
          title={t('space.channels.joinable', { smart_count: toJoin.length })}
        >
          {toJoin.map(child => (
            <JoinableRow
              key={child.roomId}
              child={child}
              isDense={isDense}
              onJoin={join}
            />
          ))}
        </SpaceSection>
      ) : null}
    </>
  )
}

/** A channel the user may join: its button joins it, the row does not. */
function JoinableRow({
  child,
  isDense,
  onJoin
}: {
  child: SpaceChild
  isDense: boolean
  onJoin: (roomId: string) => Promise<void>
}): ReactElement {
  const { t } = useI18n()
  // One join at a time per row: a second click would join twice
  const [isJoining, setIsJoining] = useState(false)
  const members = t('info.members', { smart_count: child.memberCount })
  return (
    <JoinableChannel
      data-testid="space-joinable-channel"
      name={child.name}
      detail={child.topic ? `${members} · ${child.topic}` : members}
      avatar={
        <PersonAvatar
          name={child.name}
          mxcUrl={child.avatarUrl}
          size={roomAvatarSize(0, isDense)}
        />
      }
      action={
        <Button
          variant="outlined"
          size="small"
          disabled={isJoining}
          data-testid="space-join"
          onClick={() => {
            setIsJoining(true)
            void onJoin(child.roomId).finally(() => {
              setIsJoining(false)
            })
          }}
        >
          {t('space.join')}
        </Button>
      }
    />
  )
}
