import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Alert, List, Typography } from '@linagora/twake-mui'

import type { Room } from '@/domain/room'
import { type PageStyle, publicPagePath } from '@/domain/roomManagement'
import { ColorDots } from '@/ds/ColorDots/ColorDots'
import { useDense } from '@/ds/Density/Density'
import { InviteRow } from '@/ds/InviteRow/InviteRow'
import { PanelSurface } from '@/ds/PanelCard/PanelCard'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys, permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

function useRoom(roomId: string): Room | undefined {
  const { app, accountKey } = useChatApp()
  const { data: entries } = useQuery(roomListQuery(app, accountKey))
  return (entries ?? []).find(entry => entry.room.id === roomId)?.room
}

export function PageSettings({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const room = useRoom(roomId)
  return room?.isPage === true ? <FollowRequests roomId={roomId} /> : null
}

function FollowRequests({ roomId }: { roomId: string }): ReactElement | null {
  const { t } = useI18n()
  const isDense = useDense()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const requestsKey = chatKeys.followRequests(accountKey, roomId)
  const { data: requests = [] } = useQuery({
    queryKey: requestsKey,
    queryFn: () => app.pages.fetchFollowRequests(roomId),
    enabled: permissions?.canInvite === true
  })
  const answer = useMutation({
    mutationFn: async ({
      userId,
      accept
    }: {
      userId: string
      accept: boolean
    }) => {
      const result = await app.pages.answerFollowRequest(
        roomId,
        userId,
        accept,
        'pointer'
      )
      setProblem(
        result.ok
          ? null
          : t('settings.failed', { reason: describeError(t, result.error) })
      )
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: requestsKey }),
        queryClient.invalidateQueries({
          queryKey: chatKeys.members(accountKey, roomId)
        })
      ])
  })
  if (requests.length === 0 && !problem) return null

  return (
    <Stack data-testid="page-settings">
      <SectionTitle>{t('page.requests')}</SectionTitle>
      {problem ? (
        <Stack paddingX={2} paddingY={1}>
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        </Stack>
      ) : null}
      <List dense={isDense} disablePadding data-testid="follow-requests">
        {requests.map(request => (
          <InviteRow
            key={request.userId}
            data-testid="follow-request"
            name={request.name}
            from={request.userId}
            acceptLabel={t('page.approve')}
            declineLabel={t('page.refuse')}
            onAccept={() => {
              answer.mutate({ userId: request.userId, accept: true })
            }}
            onDecline={() => {
              answer.mutate({ userId: request.userId, accept: false })
            }}
          />
        ))}
      </List>
    </Stack>
  )
}

export const PAGE_COLORS: readonly string[] = [
  '#273891',
  '#7E57E3',
  '#006BD8',
  '#038199',
  '#457D6C',
  '#B85B17',
  '#131326',
  '#646580'
]

export function PageStyleSettings({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const { app, accountKey } = useChatApp()
  const room = useRoom(roomId)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const hasPublicPage = room ? publicPagePath(room) !== null : false
  return hasPublicPage && permissions?.canEditSettings ? (
    <PageStyleView roomId={roomId} />
  ) : null
}

function PageStyleView({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const styleKey = chatKeys.pageStyle(accountKey, roomId)
  const { data: style } = useQuery({
    queryKey: styleKey,
    queryFn: () => app.pages.fetchPageStyle(roomId)
  })
  const save = async (accentColor: string): Promise<void> => {
    const result = await app.pages.savePageStyle(
      roomId,
      { accentColor },
      'pointer'
    )
    setProblem(
      result.ok
        ? null
        : t('settings.failed', { reason: describeError(t, result.error) })
    )
    if (result.ok && style) {
      queryClient.setQueryData<PageStyle>(styleKey, { ...style, accentColor })
    }
  }

  return (
    <div data-testid="page-style">
      <PanelSurface>
        <Stack paddingY={1.75} gap={1.5}>
          <Typography variant="subtitle2" color="text.secondary">
            {t('page.color')}
          </Typography>
          <ColorDots
            label={t('page.color')}
            value={style?.accentColor ?? undefined}
            palette={PAGE_COLORS}
            labelFor={index => t('page.colorN', { n: index })}
            data-testid="page-color"
            onChange={picked => {
              if (picked === undefined || picked === style?.accentColor) return
              void save(picked)
            }}
          />
          {problem ? (
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          ) : null}
        </Stack>
      </PanelSurface>
    </div>
  )
}
