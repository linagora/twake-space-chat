import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type ArchivedRoom } from '@/domain/roomArchive'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * A link to a room this account cannot see: its name, topic and members when
 * the public directory lists it, else say so; offer to join. A user banned
 * from it is told so, with no offer: a ban is lifted by a moderator.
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
  // ponytail: the directory searched by the name of the address (#general
  // of #general:server); a room it does not list has no preview
  const term = roomId.slice(1).split(':')[0] ?? ''
  const { data: preview } = useQuery({
    queryKey: chatKeys.publicRooms(accountKey, term),
    queryFn: () => app.rooms.fetchPublicRooms(term),
    select: rooms =>
      rooms.find(room => room.roomId === roomId || room.alias === roomId),
    enabled: !ban && roomId.startsWith('#')
  })
  const join = useMutation({
    mutationFn: () =>
      preview?.access === 'approval'
        ? app.pages.followPage(preview, 'pointer')
        : app.rooms.joinRoom(preview?.roomId ?? roomId, 'pointer'),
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
      {preview ? (
        <>
          <Typography variant="h6" component="p">
            {preview.name}
          </Typography>
          {preview.topic ? (
            <Typography variant="body2" color="text.secondary">
              {preview.topic}
            </Typography>
          ) : null}
        </>
      ) : (
        <Typography variant="body1">{t('chat.unavailable')}</Typography>
      )}
      {join.data?.ok && preview?.access === 'approval' ? (
        <Typography variant="body2" role="status">
          {t('switcher.asked')}
        </Typography>
      ) : (
        <Button
          variant="contained"
          disabled={join.isPending}
          onClick={() => {
            join.mutate()
          }}
        >
          {preview
            ? t(
                preview.access === 'approval'
                  ? 'switcher.ask'
                  : 'switcher.join',
                {
                  smart_count: preview.memberCount
                }
              )
            : t('chat.tryJoin')}
        </Button>
      )}
      {join.data && !join.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('chat.joinFailed')}
        </Typography>
      ) : null}
    </Stack>
  )
}
