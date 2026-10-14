import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type ArchivedRoom } from '@/domain/roomArchive'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * A link to a room this account cannot see: say so, offer to join. A user
 * banned from it is told so, with no offer: a ban is lifted by a moderator.
 */
export function RoomUnavailable({
  roomId,
  ban
}: {
  roomId: string
  ban?: ArchivedRoom['ban']
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const join = useMutation({
    mutationFn: () => app.rooms.joinRoom(roomId, 'pointer'),
    onSuccess: result =>
      result.ok ? refreshAccount(queryClient, accountKey) : undefined
  })
  if (ban)
    return (
      <Stack
        padding={3}
        gap={1}
        align="center"
        textAlign="center"
        data-testid="room-banned"
      >
        <Typography variant="body1">
          {ban.by ? t('chat.bannedBy', { name: ban.by }) : t('chat.banned')}
        </Typography>
        {ban.reason ? (
          <Typography variant="body2" color="text.secondary">
            {t('chat.bannedReason', { reason: ban.reason })}
          </Typography>
        ) : null}
      </Stack>
    )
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
