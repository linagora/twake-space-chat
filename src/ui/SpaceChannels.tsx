import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Button, List, ListItem, ListItemText } from '@linagora/twake-mui'

import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { CreateRoomDialog } from './CreateRoomDialog'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The channels of a space: open, join, create one, read them all. */
export function SpaceChannels({ spaceId }: { spaceId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [isCreating, setIsCreating] = useState(false)
  const { data: children = [] } = useQuery({
    queryKey: ['spaceChildren', accountKey, spaceId],
    queryFn: () => app.fetchSpaceChildren(spaceId)
  })
  const { data: permissions } = useQuery({
    queryKey: ['permissions', accountKey, spaceId],
    queryFn: () => app.fetchPermissions(spaceId)
  })
  const open = (roomId: string): void => {
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
  }

  return (
    <Stack data-testid="space-channels">
      <SectionTitle>{t('space.channels')}</SectionTitle>
      <Stack direction="row" gap={1} paddingX={2}>
        <Button
          variant="text"
          size="small"
          data-testid="space-mark-read"
          onClick={() => {
            void app.markSpaceAsRead(spaceId, 'pointer')
          }}
        >
          {t('space.markRead')}
        </Button>
        {permissions?.canAddChildren ? (
          <Button
            variant="text"
            size="small"
            data-testid="space-new-channel"
            onClick={() => {
              setIsCreating(true)
            }}
          >
            {t('space.newChannel')}
          </Button>
        ) : null}
      </Stack>
      <List dense>
        {children.map(child => (
          <ListItem
            key={child.roomId}
            data-testid="space-channel"
            secondaryAction={
              child.isJoined ? (
                <Button
                  variant="text"
                  size="small"
                  onClick={() => {
                    open(child.roomId)
                  }}
                >
                  {t('space.open')}
                </Button>
              ) : (
                <Button
                  size="small"
                  variant="text"
                  data-testid="space-join"
                  onClick={() => {
                    void app.joinRoom(child.roomId, 'pointer').then(result => {
                      if (result.ok) {
                        void queryClient.invalidateQueries({
                          queryKey: ['spaceChildren', accountKey, spaceId]
                        })
                        open(child.roomId)
                      }
                      return result
                    })
                  }}
                >
                  {t('space.join')}
                </Button>
              )
            }
          >
            <ListItemText
              primary={child.name}
              secondary={t('info.members', { smart_count: child.memberCount })}
              slotProps={{ primary: { variant: 'body2', noWrap: true } }}
            />
          </ListItem>
        ))}
      </List>
      {isCreating ? (
        <CreateRoomDialog
          open
          parentSpaceId={spaceId}
          onClose={() => {
            setIsCreating(false)
          }}
        />
      ) : null}
    </Stack>
  )
}
