import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  List,
  ListItem,
  ListItemText,
  TextField
} from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { ForwardRoomRow } from './ForwardRoomRow'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { PollDialog } from './lazyPanels'
import { chatKeys, roomListQuery } from './queries'
import { forwardTargets, roomLabelWithSpace } from './rankRooms'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/** What a message dialog is about; null: none open. */
export type MessageDialog = {
  kind: 'report' | 'forward' | 'versions' | 'poll'
  message: Message
} | null

/**
 * The dialogs a message opens from « More actions »: report it, forward it,
 * read its earlier versions, see who read it, correct its poll.
 */
/**
 * What came of an action on messages, as a toast of information (D636).
 * Used by useMessageActions and MessageSelectionBar.
 */
export function notifyMessage(notice: string): void {
  showToast({ message: notice, testId: 'message-notice' })
}

/**
 * An action on messages that failed, or a link to copy by hand: an error
 * toast, which stays until closed (D374, WCAG 2.2.1).
 * Used by useMessageActions and MessageSelectionBar.
 */
export function notifyMessageFailed(problem: string): void {
  showToast({ message: problem, isError: true, testId: 'message-notice' })
}

export function MessageDialogs({
  roomId,
  dialog,
  onClose,
  onDone,
  onFailed
}: {
  roomId: string
  dialog: MessageDialog
  onClose: () => void
  /** The notice to show once an action went through. */
  onDone: (notice: string) => void
  /** The error to show once an action failed. */
  onFailed: (problem: string) => void
}): ReactElement | null {
  if (!dialog) return null
  const props = { roomId, message: dialog.message, onClose, onDone, onFailed }
  switch (dialog.kind) {
    case 'report':
      return <ReportDialog {...props} />
    case 'forward':
      return (
        <ForwardDialog
          roomId={roomId}
          messages={[dialog.message]}
          onClose={onClose}
          onDone={onDone}
          onFailed={onFailed}
        />
      )
    case 'versions':
      return <VersionsDialog {...props} />
    case 'poll':
      return dialog.message.poll ? (
        <PollDialog
          roomId={roomId}
          editing={{ pollId: dialog.message.id, poll: dialog.message.poll }}
          onClose={onClose}
          onFailed={onFailed}
        />
      ) : null
  }
}

interface DialogProps {
  roomId: string
  message: Message
  onClose: () => void
  onDone: (notice: string) => void
  onFailed: (problem: string) => void
}

function ReportDialog({
  roomId,
  message,
  onClose,
  onDone,
  onFailed
}: DialogProps): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [reason, setReason] = useState('')
  const titleId = useId()
  const send = useMutation({
    mutationFn: () =>
      app.messages.reportMessage(roomId, message.id, reason, 'pointer'),
    // A failure keeps the dialog and its reason so that the user can try
    // again; the error goes out as a toast, never inside the dialog.
    onSuccess: result => {
      if (!result.ok) {
        onFailed(
          t('chat.actionFailed', { reason: describeError(t, result.error) })
        )
        return
      }
      onClose()
      onDone(t('chat.reported'))
    }
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.reportTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        <DialogContentText>{t('chat.reportText')}</DialogContentText>
        <TextField
          fullWidth
          multiline
          minRows={2}
          margin="normal"
          label={t('chat.reportReason')}
          value={reason}
          slotProps={{ htmlInput: { 'data-testid': 'report-reason' } }}
          onChange={event => {
            setReason(event.target.value)
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          color="error"
          data-testid="confirm-report"
          disabled={send.isPending}
          onClick={() => {
            send.mutate()
          }}
        >
          {t('chat.report')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/**
 * Forwards one message, or the ticked ones one after the other, to the
 * conversations ticked in the list (D234).
 */
export function ForwardDialog({
  roomId,
  messages,
  onClose,
  onDone,
  onFailed
}: {
  roomId: string
  messages: readonly Message[]
  onClose: () => void
  onDone: (notice: string) => void
  onFailed: (problem: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const [filter, setFilter] = useState('')
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>(new Map())
  const titleId = useId()
  const rooms = forwardTargets(entries, roomId, messages, filter)
  const forward = useMutation({
    mutationFn: () =>
      forwardAll(app.messages.forwardMessage, roomId, messages, picked.keys()),
    onSuccess: result => {
      onClose()
      if (result.ok)
        onDone(t('chat.forwarded', { name: [...picked.values()].join(', ') }))
      else
        onFailed(
          t('chat.actionFailed', { reason: describeError(t, result.error) })
        )
    }
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.forwardTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          size="small"
          margin="dense"
          label={t('rooms.search')}
          value={filter}
          slotProps={{ htmlInput: { 'data-testid': 'forward-filter' } }}
          onChange={event => {
            setFilter(event.target.value)
          }}
        />
        <List dense data-testid="forward-rooms">
          {rooms.map(entry => {
            const name = roomLabelWithSpace(entry, entries)
            const id = entry.room.id
            return (
              <ForwardRoomRow
                key={id}
                entry={entry}
                name={name}
                isPicked={picked.has(id)}
                disabled={forward.isPending}
                onToggle={() => {
                  const next = new Map(picked)
                  if (!next.delete(id)) next.set(id, name)
                  setPicked(next)
                }}
              />
            )
          })}
        </List>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="forward-send"
          disabled={picked.size === 0 || forward.isPending}
          onClick={() => {
            forward.mutate()
          }}
        >
          {t('chat.forward')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/**
 * Forwards `messages` to each room of `toRoomIds`, one room after the other
 * and the messages in order, so that they arrive in the order of the
 * timeline; stops at the first failure and answers it. Used by: ForwardDialog.
 */
async function forwardAll(
  forwardMessage: ChatApp['messages']['forwardMessage'],
  fromRoomId: string,
  messages: readonly Message[],
  toRoomIds: Iterable<string>
): ReturnType<ChatApp['messages']['forwardMessage']> {
  for (const toRoomId of toRoomIds) {
    for (const message of messages) {
      const result = await forwardMessage(
        fromRoomId,
        message.id,
        toRoomId,
        'pointer'
      )
      if (!result.ok) return result
    }
  }
  return { ok: true }
}

/**
 * Calls `close` once, the first time `failed` is true.
 *
 * How it works: an Effect, since the failure is learnt from a query result
 * (TanStack Query v5 has no `onError` on `useQuery`); a ref remembers that it
 * ran, so that the double run of StrictMode or a later render never closes
 * twice. Used by: VersionsDialog.
 */
function useCloseOnceFailed(failed: boolean, close: () => void): void {
  const closed = useRef(false)
  useEffect(() => {
    if (!failed || closed.current) return
    closed.current = true
    close()
  }, [failed, close])
}

/**
 * The « Edit history » of a message, newest first. It closes with a toast
 * when the history cannot be loaded, or comes back empty (the server no
 * longer knows the message). Used by: MessageDialogs.
 */
function VersionsDialog({
  roomId,
  message,
  onClose,
  onFailed
}: DialogProps): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { clock } = useDisplayPreferences()
  const titleId = useId()
  const { data: versions, isError } = useQuery({
    queryKey: chatKeys.messageVersions(accountKey, roomId, message.id),
    queryFn: () =>
      app.messages.fetchMessageVersions(roomId, message.id, 'pointer')
  })
  useCloseOnceFailed(isError || versions?.length === 0, () => {
    onClose()
    onFailed(t('chat.versionsFailed'))
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.versionsTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        <List data-testid="message-versions">
          {(versions ?? []).toReversed().map((version, index) => (
            <ListItem key={`${String(version.sentAt)}-${String(index)}`}>
              <ListItemText
                primary={version.text}
                secondary={`${formatDay(version.sentAt, Date.now(), lang)} ${formatTime(version.sentAt, lang, clock)}${
                  index === 0 ? ` · ${t('chat.currentVersion')}` : ''
                }`}
              />
            </ListItem>
          ))}
        </List>
      </DialogContent>
      <DialogActions></DialogActions>
    </Dialog>
  )
}
