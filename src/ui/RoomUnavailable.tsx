import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { refreshAccount } from './queries'
import { useI18n } from './useI18n'

/** A link to a room this account cannot see: say so, offer to join. */
export function RoomUnavailable({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const join = useMutation({
    mutationFn: () => app.rooms.joinRoom(roomId, 'pointer'),
    onSuccess: result =>
      result.ok ? refreshAccount(queryClient, accountKey) : undefined
  })
  return (
    <Stack
      padding={3}
      gap={2}
      align="center"
      textAlign="center"
      data-testid="room-unavailable"
    >
      <Typography variant="body1">{t('chat.unavailable')}</Typography>
      <Button
        variant="contained"
        disabled={join.isPending}
        onClick={() => {
          join.mutate()
        }}
      >
        {t('chat.tryJoin')}
      </Button>
      {join.data && !join.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('chat.joinFailed')}
        </Typography>
      ) : null}
    </Stack>
  )
}
