import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { normalizeForSearch, type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { readDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

/** What a message dialog is about; null: none open. */
export type MessageDialog = {
  kind: 'report' | 'forward' | 'versions' | 'readers'
  message: Message
} | null

/**
 * The dialogs a message opens from « More actions »: report it, forward it,
 * read its earlier versions, see who read it.
 */
export function MessageDialogs({
  roomId,
  dialog,
  onClose,
  onDone
}: {
  roomId: string
  dialog: MessageDialog
  onClose: () => void
  /** The notice to show once an action went through, or failed. */
  onDone: (notice: string) => void
}): ReactElement | null {
  if (!dialog) return null
  const props = { roomId, message: dialog.message, onClose, onDone }
  switch (dialog.kind) {
    case 'report':
      return <ReportDialog {...props} />
    case 'forward':
      return <ForwardDialog {...props} />
    case 'versions':
      return <VersionsDialog {...props} />
    case 'readers':
      return <ReadersDialog {...props} />
  }
}

interface DialogProps {
  roomId: string
  message: Message
  onClose: () => void
  onDone: (notice: string) => void
}

function ReportDialog({
  roomId,
  message,
  onClose,
  onDone
}: DialogProps): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [reason, setReason] = useState('')
  const [isSending, setIsSending] = useState(false)
  const send = async (): Promise<void> => {
    setIsSending(true)
    const result = await app.reportMessage(
      roomId,
      message.id,
      reason,
      'pointer'
    )
    onClose()
    onDone(
      result.ok
        ? t('chat.reported')
        : t('chat.actionFailed', { reason: describeError(t, result.error) })
    )
  }
  return (
    <Dialog open size="small" aria-labelledby="report-title" onClose={onClose}>
      <DialogTitle id="report-title">{t('chat.reportTitle')}</DialogTitle>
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
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          color="error"
          data-testid="confirm-report"
          disabled={isSending}
          onClick={() => {
            void send()
          }}
        >
          {t('chat.report')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

function ForwardDialog({
  roomId,
  message,
  onClose,
  onDone
}: DialogProps): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const [filter, setFilter] = useState('')
  const [isSending, setIsSending] = useState(false)
  const needle = normalizeForSearch(filter.trim())
  const rooms = entries
    .filter(entry =>
      normalizeForSearch(entry.room.name || entry.room.id).includes(needle)
    )
    // ponytail: the 50 first matches; type to narrow a long list
    .slice(0, 50)
  const forward = async (toRoomId: string, name: string): Promise<void> => {
    setIsSending(true)
    const result = await app.forwardMessage(
      roomId,
      message.id,
      toRoomId,
      'pointer'
    )
    onClose()
    onDone(
      result.ok
        ? t('chat.forwarded', { name })
        : t('chat.actionFailed', { reason: describeError(t, result.error) })
    )
  }
  return (
    <Dialog open size="small" aria-labelledby="forward-title" onClose={onClose}>
      <DialogTitle id="forward-title">{t('chat.forwardTitle')}</DialogTitle>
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
            const name = entry.room.name || entry.room.id
            return (
              <ListItem key={entry.room.id} disablePadding>
                <ListItemButton
                  disabled={isSending}
                  data-testid="forward-room"
                  onClick={() => {
                    void forward(entry.room.id, name)
                  }}
                >
                  <ListItemText primary={name} />
                </ListItemButton>
              </ListItem>
            )
          })}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  )
}

function VersionsDialog({
  roomId,
  message,
  onClose
}: DialogProps): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: versions } = useQuery({
    queryKey: ['messageVersions', accountKey, roomId, message.id],
    queryFn: () => app.fetchMessageVersions(roomId, message.id, 'pointer')
  })
  return (
    <Dialog
      open
      size="small"
      aria-labelledby="versions-title"
      onClose={onClose}
    >
      <DialogTitle id="versions-title">{t('chat.versionsTitle')}</DialogTitle>
      <DialogContent>
        <List data-testid="message-versions">
          {(versions ?? []).toReversed().map((version, index) => (
            <ListItem key={`${String(version.sentAt)}-${String(index)}`}>
              <ListItemText
                primary={version.text}
                secondary={`${formatDay(version.sentAt, Date.now(), lang)} ${formatTime(version.sentAt, lang, readDisplayPreferences().clock)}${
                  index === 0 ? ` · ${t('chat.currentVersion')}` : ''
                }`}
              />
            </ListItem>
          ))}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  )
}

function ReadersDialog({
  roomId,
  message,
  onClose
}: DialogProps): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: readers } = useQuery({
    queryKey: ['messageReaders', accountKey, roomId, message.id],
    queryFn: () => app.fetchMessageReaders(roomId, message.id, 'pointer')
  })
  return (
    <Dialog open size="small" aria-labelledby="readers-title" onClose={onClose}>
      <DialogTitle id="readers-title">{t('chat.readersTitle')}</DialogTitle>
      <DialogContent>
        {readers?.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t('chat.noReaders')}
          </Typography>
        ) : (
          <List dense data-testid="message-readers">
            {(readers ?? []).map(reader => (
              <ListItem key={reader.userId}>
                <ListItemText primary={reader.name} secondary={reader.userId} />
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  )
}
