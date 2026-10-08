import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ReactElement } from 'react'

import { Alert, Button, List, TextField, Typography } from '@linagora/twake-mui'

import { InviteRow } from '@/ds/InviteRow/InviteRow'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys, permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

/** `#le-figaro:twake.app` gives `le-figaro`, the address of its public page. */
function slugOf(alias: string): string {
  return alias.slice(1, alias.indexOf(':'))
}

/** The room is a Broadcast (D90). */
function useIsPage(roomId: string): boolean {
  const { app, accountKey } = useChatApp()
  const { data: entries } = useQuery(roomListQuery(app, accountKey))
  return (entries ?? []).some(
    entry => entry.room.id === roomId && entry.room.isPage === true
  )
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
  const isPage = useIsPage(roomId)
  return isPage ? <PageSettingsView roomId={roomId} /> : null
}

function PageSettingsView({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, publicPagesUrl = null } = useChatApp()
  const queryClient = useQueryClient()
  const coverInput = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [isCopied, setIsCopied] = useState(false)
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const alias = entries.find(entry => entry.room.id === roomId)?.room.alias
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
  // Only an open Broadcast has an address, and so a public page
  const link =
    alias && publicPagesUrl ? `${publicPagesUrl}/b/${slugOf(alias)}` : null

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
            <Button
              size="small"
              data-testid="page-link-copy"
              onClick={() => {
                void navigator.clipboard.writeText(link).then(() => {
                  setIsCopied(true)
                  app.tracking.trackUiAction({
                    name: 'page_link_copied',
                    roomId,
                    input: 'pointer'
                  })
                  return undefined
                })
              }}
            >
              {isCopied ? t('info.copied') : t('page.copyLink')}
            </Button>
          </Stack>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t('page.noPublicPage')}
          </Typography>
        )}
        {permissions?.canEditSettings ? (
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
          <List disablePadding data-testid="follow-requests">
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
