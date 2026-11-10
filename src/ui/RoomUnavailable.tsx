import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult
} from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type Result } from '@/domain/result'
import { type ArchivedRoom } from '@/domain/roomArchive'
import { type RoomPreview } from '@/domain/roomManagement'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount, roomPreviewQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * A link to a room this account is not in: its name, topic and members as
 * the homeserver describes it, asking the servers of the link for a room of
 * another server (MSC3266), else say so; offer to join through them. A user
 * banned from it is told so, with no offer: a ban is lifted by a moderator.
 */
export function RoomUnavailable({
  roomId,
  via = [],
  ban
}: {
  roomId: string
  /** The servers the link names (`?via=`). */
  via?: readonly string[]
  ban?: ArchivedRoom['ban']
}): ReactElement {
  return ban ? (
    <RoomBanned ban={ban} />
  ) : (
    <RoomOutside roomId={roomId} via={via} />
  )
}

function RoomBanned({
  ban
}: {
  ban: NonNullable<ArchivedRoom['ban']>
}): ReactElement {
  const { t } = useI18n()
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
}

function RoomOutside({
  roomId,
  via
}: {
  roomId: string
  via: readonly string[]
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: preview } = useQuery(
    roomPreviewQuery(app, accountKey, roomId, via)
  )
  const isApproval = preview?.access === 'approval'
  const join = useJoin(roomId, via, preview)
  return (
    <Stack
      padding={3}
      gap={2}
      align="center"
      textAlign="center"
      data-testid="room-unavailable"
    >
      <PreviewText preview={preview} />
      {join.data?.ok && isApproval ? (
        <Typography variant="body2" role="status">
          {t('switcher.asked')}
        </Typography>
      ) : (
        <Button
          variant="contained"
          disabled={join.isPending || join.data?.ok === true}
          data-testid="room-unavailable-join"
          onClick={() => {
            join.mutate()
          }}
        >
          {joinLabel(t, preview)}
        </Button>
      )}
      {join.data?.ok === false ? (
        <Typography variant="body2" color="error" role="alert">
          {t('chat.joinFailed')}
        </Typography>
      ) : null}
    </Stack>
  )
}

/**
 * Joins the room through the servers of the link, or asks to join one on
 * approval (knock).
 */
function useJoin(
  roomId: string,
  via: readonly string[],
  preview: RoomPreview | null | undefined
): UseMutationResult<Result<string>> {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (): Promise<Result<string>> =>
      preview?.access === 'approval'
        ? app.pages.followPage(preview, 'pointer')
        : app.rooms.joinRoom(preview?.roomId ?? roomId, 'pointer', via),
    onSuccess: result =>
      result.ok
        ? Promise.all([
            refreshAccount(queryClient, accountKey),
            // Joined: the preview says so, and the room shows once it comes
            queryClient.invalidateQueries({
              queryKey: chatKeys.roomPreview(accountKey, roomId, via)
            })
          ])
        : undefined
  })
}

/** Join, ask to join on approval, or try an address no server describes. */
function joinLabel(
  t: ReturnType<typeof useI18n>['t'],
  preview: RoomPreview | null | undefined
): string {
  if (!preview) return t('chat.tryJoin')
  return t(preview.access === 'approval' ? 'switcher.ask' : 'switcher.join', {
    smart_count: preview.memberCount
  })
}

/** The name and topic of the room, or that no server describes it. */
function PreviewText({
  preview
}: {
  preview: RoomPreview | null | undefined
}): ReactElement {
  const { t } = useI18n()
  if (!preview)
    return <Typography variant="body1">{t('chat.unavailable')}</Typography>
  return (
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
  )
}
