import { useMutation, useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { isGif } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { hasGifsOff } from '@/domain/room'
import { normalizeForSearch } from '@/domain/search'
import { PickRowButton } from '@/ds/PickRowButton/PickRowButton'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { roomListQuery } from './queries'
import { matchesRoom, roomLabel } from './rankRooms'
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
      return (
        <ForwardDialog
          roomId={roomId}
          messages={[dialog.message]}
          onClose={onClose}
          onDone={onDone}
        />
      )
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
  const titleId = useId()
  const send = useMutation({
    mutationFn: () =>
      app.messages.reportMessage(roomId, message.id, reason, 'pointer'),
    onSuccess: result => {
      onClose()
      onDone(
        result.ok
          ? t('chat.reported')
          : t('chat.actionFailed', { reason: describeError(t, result.error) })
      )
    }
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('chat.reportTitle')}</DialogTitle>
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
 * conversations ticked in the list (D232).
 */
export function ForwardDialog({
  roomId,
  messages,
  onClose,
  onDone
}: {
  roomId: string
  messages: readonly Message[]
  onClose: () => void
  onDone: (notice: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const [filter, setFilter] = useState('')
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>(new Map())
  const titleId = useId()
  const needle = normalizeForSearch(filter.trim())
  // A GIF never goes to a room whose owner turned them off (D146)
  const hasGif = messages.some(
    message => message.attachment !== null && isGif(message.attachment)
  )
  const rooms = entries
    // Only rooms one can write to: no space (D170), no replaced room, no
    // direct room whose other member left, not the room of the message (#453)
    .filter(
      ({ room }) =>
        room.id !== roomId &&
        !room.isSpace &&
        !room.replacedBy &&
        !room.isPeerGone
    )
    .filter(entry => !(hasGif && hasGifsOff(entry.room)))
    .filter(entry => matchesRoom(entry, needle))
    // ponytail: the 50 first matches; type to narrow a long list
    .slice(0, 50)
  const forward = useMutation({
    mutationFn: async () => {
      // One conversation after the other, the messages in order, so that
      // they arrive in the order of the timeline
      for (const toRoomId of picked.keys()) {
        for (const message of messages) {
          const result = await app.messages.forwardMessage(
            roomId,
            message.id,
            toRoomId,
            'pointer'
          )
          if (!result.ok) return result
        }
      }
      return { ok: true as const }
    },
    onSuccess: result => {
      onClose()
      onDone(
        result.ok
          ? t('chat.forwarded', { name: [...picked.values()].join(', ') })
          : t('chat.actionFailed', { reason: describeError(t, result.error) })
      )
    }
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('chat.forwardTitle')}</DialogTitle>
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
            const name = roomLabel(entry)
            const id = entry.room.id
            const isPicked = picked.has(id)
            return (
              <ListItem key={id} disablePadding>
                <PickRowButton
                  role="checkbox"
                  aria-checked={isPicked}
                  selected={isPicked}
                  disabled={forward.isPending}
                  data-testid="forward-room"
                  onClick={() => {
                    const next = new Map(picked)
                    if (!next.delete(id)) next.set(id, name)
                    setPicked(next)
                  }}
                >
                  <Checkbox
                    edge="start"
                    checked={isPicked}
                    tabIndex={-1}
                    disableRipple
                    slotProps={{
                      input: { 'aria-hidden': true, readOnly: true }
                    }}
                  />
                  <ListItemAvatar>
                    <PersonAvatar
                      name={name}
                      mxcUrl={entry.room.avatarUrl ?? null}
                      size={40}
                    />
                  </ListItemAvatar>
                  <ListItemText primary={name} />
                </PickRowButton>
              </ListItem>
            )
          })}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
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

function VersionsDialog({
  roomId,
  message,
  onClose
}: DialogProps): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { clock } = useDisplayPreferences()
  const titleId = useId()
  const { data: versions } = useQuery({
    queryKey: ['messageVersions', accountKey, roomId, message.id],
    queryFn: () =>
      app.messages.fetchMessageVersions(roomId, message.id, 'pointer')
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('chat.versionsTitle')}</DialogTitle>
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
  const titleId = useId()
  const { data: readers } = useQuery({
    queryKey: ['messageReaders', accountKey, roomId, message.id],
    queryFn: () =>
      app.messages.fetchMessageReaders(roomId, message.id, 'pointer')
  })
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('chat.readersTitle')}</DialogTitle>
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
