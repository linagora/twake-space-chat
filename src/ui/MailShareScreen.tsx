import { useMutation, useQuery } from '@tanstack/react-query'
import { useRef, useState, type ReactElement } from 'react'

import { Alert, Button, List, TextField, Typography } from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'
import { type ShareMailResult } from '@/application/useCases/shareMail'
import { type MailShare } from '@/domain/mailShare'
import { KeyScope } from '@/ds/KeyScope/KeyScope'
import { Loading } from '@/ds/Loading/Loading'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'

import { MailTargetRow } from './MailTargetRow'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { formatShortDate } from './format'
import { mailTargetRows, type MailTargetRow as Row } from './mailShareRows'
import { mailSenderQuery, roomListQuery } from './queries'
import { useI18n, type Translate } from './useI18n'

export interface MailShareDone {
  roomId: string
  eventId: string
  url: string
}

function useMailTargets(
  email: string,
  filter: string
): { rows: Row[] | null; isFailed: boolean; retry: () => void } {
  const { app, accountKey } = useChatApp()
  const rooms = useQuery({ ...roomListQuery(app, accountKey), retry: false })
  const sender = useQuery(mailSenderQuery(app, accountKey, email))
  const entries = rooms.data
  return {
    rows:
      entries !== undefined && !sender.isPending
        ? mailTargetRows(entries, sender.data ?? null, filter)
        : null,
    isFailed: rooms.isError,
    retry: () => void rooms.refetch()
  }
}

function problemOf(
  t: Translate,
  result: ShareMailResult | undefined,
  isError: boolean
): string | null {
  if (result?.ok !== false && !isError) return null
  const code = result?.ok === false ? result.error : null
  return t('chat.actionFailed', { reason: describeError(t, code) })
}

function useSendMail(
  share: MailShare,
  onDone: (done: MailShareDone) => void
): {
  send: (target: Row['target'], comment: string) => void
  isLocked: boolean
  problem: string | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const isSending = useRef(false)
  const mutation = useMutation({
    mutationFn: (request: { target: Row['target']; comment: string }) =>
      app.messages.shareMail({
        share,
        ...request,
        origin: window.location.origin,
        input: 'pointer'
      }),
    onSuccess: result => {
      if (result.ok) {
        const { roomId, eventId, url } = result
        onDone({ roomId, eventId, url })
      }
    },
    onSettled: result => {
      isSending.current = result?.ok === true
    }
  })
  const problem = problemOf(t, mutation.data, mutation.isError)
  return {
    send: (target, comment) => {
      if (isSending.current) return
      isSending.current = true
      mutation.mutate({ target, comment })
    },
    isLocked: mutation.isPending || mutation.data?.ok === true,
    problem
  }
}

function TargetList({
  targets,
  filter,
  picked,
  disabled,
  onPick
}: {
  targets: ReturnType<typeof useMailTargets>
  filter: string
  picked: Row | null
  disabled: boolean
  onPick: (row: Row) => void
}): ReactElement {
  const { t } = useI18n()
  if (targets.isFailed) {
    return (
      <Stack gap={1} align="start">
        <Alert severity="error" role="alert">
          {t('mailShare.loadFailed')}
        </Alert>
        <Button data-testid="mail-share-retry" onClick={targets.retry}>
          {t('mailShare.retry')}
        </Button>
      </Stack>
    )
  }
  if (targets.rows === null) {
    return (
      <div role="status">
        <Loading label={t('common.loading')} />
      </div>
    )
  }
  if (targets.rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t(filter.trim() ? 'mailShare.noMatch' : 'mailShare.none')}
      </Typography>
    )
  }
  return (
    <List component="div" role="radiogroup" aria-label={t('mailShare.to')}>
      {targets.rows.map(row => (
        <MailTargetRow
          key={row.key}
          row={row}
          isPicked={picked?.key === row.key}
          disabled={disabled}
          onPick={() => {
            onPick(row)
          }}
        />
      ))}
    </List>
  )
}

export function MailShareScreen({
  share,
  onDone,
  onCancel
}: {
  share: MailShare
  onDone: (done: MailShareDone) => void
  onCancel: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [filter, setFilter] = useState('')
  const [comment, setComment] = useState('')
  const [picked, setPicked] = useState<Row | null>(null)
  const targets = useMailTargets(share.from.email, filter)
  const { send, isLocked, problem } = useSendMail(share, onDone)
  const cancel = (input: InputMethod): void => {
    app.tracking.trackUiAction({ name: 'mail_share_cancelled', input })
    onCancel()
  }
  return (
    <KeyScope
      onKeyDown={event => {
        if (event.key === 'Escape') cancel('keyboard')
      }}
    >
      <Stack grow>
        <PaneHeader
          level={1}
          focusKey="mail-share"
          title={t('mailShare.title')}
        />
        <Stack grow scroll padding={2} gap={2}>
          <Stack>
            <Typography variant="subtitle2">{share.subject}</Typography>
            <Typography variant="body2" color="text.secondary">
              {share.from.name ?? share.from.email}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {formatShortDate(Date.parse(share.date))}
            </Typography>
          </Stack>
          <TextField
            type="search"
            size="small"
            label={t('rooms.search')}
            slotProps={{ htmlInput: { 'data-testid': 'mail-share-search' } }}
            value={filter}
            onChange={event => {
              setFilter(event.target.value)
            }}
          />
          <TargetList
            targets={targets}
            filter={filter}
            picked={picked}
            disabled={isLocked}
            onPick={setPicked}
          />
          <TextField
            multiline
            minRows={2}
            slotProps={{ htmlInput: { 'data-testid': 'mail-share-comment' } }}
            label={t('mailShare.comment')}
            value={comment}
            onChange={event => {
              setComment(event.target.value)
            }}
          />
          {problem ? (
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          ) : null}
        </Stack>
        <Stack direction="row" gap={1} justify="end" padding={2}>
          <Button
            data-testid="mail-share-cancel"
            onClick={() => {
              cancel('pointer')
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="contained"
            data-testid="mail-share-send"
            disabled={picked === null || isLocked}
            onClick={() => {
              if (picked) send(picked.target, comment)
            }}
          >
            {t('common.send')}
          </Button>
        </Stack>
      </Stack>
    </KeyScope>
  )
}
