import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { ChatRows } from './ChatRows'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * The channels of a space, as the chats in common of a profile: the whole
 * row opens one, joining it first when the user is not in it.
 */
export function SpaceChannels({
  spaceId
}: {
  spaceId: string
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: children = [] } = useQuery({
    queryKey: chatKeys.spaceChildren(accountKey, spaceId),
    queryFn: () => app.rooms.fetchSpaceChildren(spaceId)
  })
  if (children.length === 0) return null
  const open = (roomId: string): void => {
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
  }
  return (
    <ChatRows
      title={t('space.channels.title')}
      testId="space-channels"
      rowTestId="space-channel"
      rows={children.map(child => ({
        id: child.roomId,
        name: child.name,
        avatarUrl: child.avatarUrl
      }))}
      onOpen={roomId => {
        if (children.find(child => child.roomId === roomId)?.isJoined) {
          open(roomId)
          return
        }
        void app.rooms.joinRoom(roomId, 'pointer').then(result => {
          if (result.ok) {
            void queryClient.invalidateQueries({
              queryKey: chatKeys.spaceChildren(accountKey, spaceId)
            })
            open(roomId)
          }
          return result
        })
      }}
    />
  )
}
