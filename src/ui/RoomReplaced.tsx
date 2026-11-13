import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Button, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * Where the composer was, in a room that was upgraded (`m.room.tombstone`):
 * nothing can be sent here, the conversation goes on in the new room, joined
 * on the way when the user is not in it yet.
 */
export function RoomReplaced({
  roomId,
  replacedBy
}: {
  roomId: string
  replacedBy: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const open = useMutation({
    mutationFn: async () => {
      // Joining a room one is in answers at once
      const result = await app.rooms.joinRoom(replacedBy, 'pointer')
      if (result.ok) {
        app.tracking.trackUiAction({
          name: 'replacement_room_opened',
          roomId,
          input: 'pointer'
        })
        await refreshAccount(queryClient, accountKey)
        await navigate(`/rooms/${encodeURIComponent(replacedBy)}`)
      }
      return result
    }
  })
  return (
    <Stack
      direction="row"
      align="center"
      gap={2}
      paddingX={3}
      paddingY={2}
      data-testid="room-replaced"
    >
      <Typography variant="body2" color="text.secondary">
        {t('chat.roomReplaced')}
      </Typography>
      <Button
        size="small"
        variant="contained"
        disabled={open.isPending}
        data-testid="room-replaced-open"
        onClick={() => {
          open.mutate()
        }}
      >
        {t('chat.openReplacement')}
      </Button>
      {open.data && !open.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('chat.replacementFailed')}
        </Typography>
      ) : null}
    </Stack>
  )
}
