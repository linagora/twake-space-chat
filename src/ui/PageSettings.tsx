import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ReactElement } from 'react'

import { Alert, Button, List, TextField, Typography } from '@linagora/twake-mui'

import type { Room } from '@/domain/room'
import { publicPagePath } from '@/domain/roomManagement'
import { useDense } from '@/ds/Density/Density'
import { InviteRow } from '@/ds/InviteRow/InviteRow'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys, permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'
import { usePublicLink } from './usePublicLink'

/** The room if it is a Broadcast (D90). */
function usePage(roomId: string): Room | undefined {
  const { app, accountKey } = useChatApp()
  const { data: entries } = useQuery(roomListQuery(app, accountKey))
  return (entries ?? []).find(
    entry => entry.room.id === roomId && entry.room.isPage === true
  )?.room
}

/**
 * What a Broadcast adds to the info of its room (DECISION.md D90): the link
 * of its public page, its cover and colour, and the requests to follow it.
 * Null for any other room.
 */
export function PageSettings({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const page = usePage(roomId)
  // Cover and colour style a public page: none to style without one (D178)
  return page ? (
    <PageSettingsView
      roomId={roomId}
      hasPublicPage={publicPagePath(page) !== null}
    />
  ) : null
}

function PageSettingsView({
  roomId,
  hasPublicPage
}: {
  roomId: string
  hasPublicPage: boolean
}): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const coverInput = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { link, isCopied, copy } = usePublicLink(roomId)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const styleKey = ['pageStyle', accountKey, roomId]
  const { data: style } = useQuery({
    queryKey: styleKey,
    queryFn: () => app.pages.fetchPageStyle(roomId)
  })
  const requestsKey = ['followRequests', accountKey, roomId]
  const { data: requests = [] } = useQuery({
    queryKey: requestsKey,
    queryFn: () => app.pages.fetchFollowRequests(roomId),
    enabled: permissions?.canInvite === true
  })
  const [color, setColor] = useState<string | null>(null)
  const shownColor = color ?? style?.accentColor ?? '#2b6cb0'
  const report = (result: { ok: boolean; error?: string }): void => {
    setProblem(
      result.ok
        ? null
        : t('settings.failed', { reason: describeError(t, result.error) })
    )
    if (result.ok) void queryClient.invalidateQueries({ queryKey: styleKey })
  }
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
      report(result)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: requestsKey }),
        queryClient.invalidateQueries({
          queryKey: chatKeys.members(accountKey, roomId)
        })
      ])
  })

  return (
    <Stack data-testid="page-settings">
      <SectionTitle>{t('page.title')}</SectionTitle>
      <Stack paddingX={2} paddingY={1} gap={1.5}>
        {link ? (
          <Stack direction="row" align="center" gap={1}>
            <Stack grow>
              <Typography
                variant="body2"
                component="a"
                href={link}
                target="_blank"
                rel="noreferrer"
                noWrap
                data-testid="page-link"
              >
                {link}
              </Typography>
            </Stack>
            <Button size="small" data-testid="page-link-copy" onClick={copy}>
              {isCopied ? t('info.copied') : t('page.copyLink')}
            </Button>
          </Stack>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t('page.noPublicPage')}
          </Typography>
        )}
        {permissions?.canEditSettings && hasPublicPage ? (
          <>
            <input
              ref={coverInput}
              type="file"
              accept="image/*"
              hidden
              onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file) return
                void file
                  .arrayBuffer()
                  .then(buffer =>
                    app.pages.savePageStyle(
                      roomId,
                      {
                        cover: {
                          name: file.name,
                          mimeType: file.type,
                          data: new Uint8Array(buffer)
                        }
                      },
                      'pointer'
                    )
                  )
                  .then(result => {
                    report(result)
                    return result
                  })
              }}
            />
            <Button
              size="small"
              data-testid="page-cover"
              onClick={() => coverInput.current?.click()}
            >
              {t('page.cover')}
            </Button>
            <TextField
              size="small"
              type="color"
              label={t('page.color')}
              value={shownColor}
              slotProps={{ htmlInput: { 'data-testid': 'page-color' } }}
              onChange={event => {
                setColor(event.target.value)
              }}
              onBlur={() => {
                if (color === null || color === style?.accentColor) return
                void app.pages
                  .savePageStyle(roomId, { accentColor: color }, 'pointer')
                  .then(result => {
                    report(result)
                    return result
                  })
              }}
            />
          </>
        ) : null}
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </Stack>
      {requests.length > 0 ? (
        <>
          <SectionTitle>{t('page.requests')}</SectionTitle>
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
        </>
      ) : null}
    </Stack>
  )
}
