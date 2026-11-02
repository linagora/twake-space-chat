import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Icon, Peoples, PersonAdd, Setting } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { IconAction } from '@/ds/IconAction/IconAction'
import { SpaceCard } from '@/ds/SpaceCard/SpaceCard'

import { AddMembersDialog } from './AddMembersDialog'
import { PersonAvatar } from './PersonAvatar'
import { SpaceChannels } from './SpaceChannels'
import { useChatApp } from './chatAppContext'
import { createPath } from './createPath'
import { chatKeys, membersQuery, permissionsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * What a space shows in place of a conversation (D170): a space is no
 * conversation, its channels are. Its name, who may come in, what it is for,
 * the three things to do there (invite, make a channel, open its info) and
 * its channels, where the conversations are.
 */
export function SpaceLanding({
  info,
  isOpenToAll,
  onOpenInfo
}: {
  info: RoomInfo
  /** Anyone may join: a public space. */
  isOpenToAll: boolean
  onOpenInfo: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [isAdding, setIsAdding] = useState(false)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, info.roomId)
  )
  const { data: members = [] } = useQuery(
    membersQuery(app, accountKey, info.roomId)
  )
  return (
    <>
      <SpaceCard
        avatar={
          <PersonAvatar name={info.name} mxcUrl={info.avatarUrl} size={80} />
        }
        name={info.name}
        kind={t(isOpenToAll ? 'space.public' : 'space.private')}
        isOpenToAll={isOpenToAll}
        members={t('info.members', { smart_count: info.memberCount })}
        description={info.description}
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
            {permissions?.canAddChildren ? (
              <Button
                variant="contained"
                startIcon={<Icon icon={Peoples} size={16} />}
                data-testid="space-create-channel"
                onClick={() => {
                  void navigate(
                    createPath('group', pathname, { parent: info.roomId })
                  )
                }}
              >
                {t('create.new.group')}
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
        <SpaceChannels spaceId={info.roomId} />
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
