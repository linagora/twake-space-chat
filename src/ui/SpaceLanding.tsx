import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Icon, PersonAdd, Setting } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { IconAction } from '@/ds/IconAction/IconAction'
import { SpaceCard } from '@/ds/SpaceCard/SpaceCard'

import { AddMembersDialog } from './AddMembersDialog'
import { PersonAvatar } from './PersonAvatar'
import { SpaceChannelLists } from './SpaceChannelLists'
import { useChatApp } from './chatAppContext'
import { chatKeys, membersQuery, permissionsQuery } from './queries'
import { useI18n } from './useI18n'

export function SpaceLanding({
  info,
  isOpenToAll,
  onOpenInfo
}: {
  info: RoomInfo
  isOpenToAll: boolean
  onOpenInfo: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [isAdding, setIsAdding] = useState(false)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, info.roomId)
  )
  const { data: members = [] } = useQuery(
    membersQuery(app, accountKey, info.roomId)
  )
  const { data: children = [] } = useQuery({
    queryKey: chatKeys.spaceChildren(accountKey, info.roomId),
    queryFn: () => app.rooms.fetchSpaceChildren(info.roomId)
  })
  const channelCount = children.filter(
    child => child.isJoined || child.isJoinable
  ).length
  return (
    <>
      <SpaceCard
        avatar={
          <PersonAvatar name={info.name} mxcUrl={info.avatarUrl} size={80} />
        }
        name={info.name}
        kind={t(isOpenToAll ? 'space.public' : 'space.private')}
        isOpenToAll={isOpenToAll}
        stats={`${t('info.members', { smart_count: info.memberCount })} · ${t('space.channelCount', { smart_count: channelCount })}`}
        description={info.description}
        addDescription={
          permissions?.canEditSettings
            ? { label: t('space.addDescription'), onClick: onOpenInfo }
            : undefined
        }
        actions={
          <>
            {permissions?.canInvite ? (
              <Button
                variant="contained"
                startIcon={<Icon icon={PersonAdd} size={16} />}
                data-testid="space-invite"
                onClick={() => {
                  setIsAdding(true)
                }}
              >
                {t('space.invite')}
              </Button>
            ) : null}
            <IconAction
              label={t('info.show')}
              color="primary"
              data-testid="space-open-info"
              onClick={onOpenInfo}
            >
              <Icon icon={Setting} />
            </IconAction>
          </>
        }
      >
        <SpaceChannelLists
          spaceId={info.roomId}
          channels={children}
          canAddChildren={permissions?.canAddChildren === true}
        />
      </SpaceCard>
      {isAdding ? (
        <AddMembersDialog
          roomId={info.roomId}
          memberIds={new Set(members.map(member => member.userId))}
          onClose={() => {
            setIsAdding(false)
          }}
          onInvited={() => {
            void queryClient.invalidateQueries({
              queryKey: chatKeys.members(accountKey, info.roomId)
            })
          }}
        />
      ) : null}
    </>
  )
}
