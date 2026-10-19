import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Button, List, ListItem, ListItemText } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The channels of a space: open, join, create one, read them all. */
export function SpaceChannels({ spaceId }: { spaceId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: children = [] } = useQuery({
    queryKey: ['spaceChildren', accountKey, spaceId],
    queryFn: () => app.rooms.fetchSpaceChildren(spaceId)
  })
  const open = (roomId: string): void => {
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
  }

  return (
    <Stack data-testid="space-channels">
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
                    void app.rooms
                      .joinRoom(child.roomId, 'pointer')
                      .then(result => {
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
    </Stack>
  )
}
