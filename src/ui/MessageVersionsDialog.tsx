import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, type ReactElement } from 'react'

import {
  Dialog,
  DialogActions,
  DialogContent,
  List,
  ListItem,
  ListItemText
} from '@linagora/twake-mui'

import { type Message } from '@/domain/message'
import { UserText } from '@/ds/UserText/UserText'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

function useCloseOnceFailed(failed: boolean, close: () => void): void {
  const closed = useRef(false)
  useEffect(() => {
    if (!failed || closed.current) return
    closed.current = true
    close()
  }, [failed, close])
}

export function MessageVersionsDialog({
  roomId,
  message,
  onClose,
  onFailed
}: {
  roomId: string
  message: Message
  onClose: () => void
  onFailed: (problem: string) => void
}): ReactElement {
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
    <Dialog
      data-testid="message-versions-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.versionsTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        <List data-testid="message-versions">
          {(versions ?? []).toReversed().map((version, index) => (
            <ListItem key={`${String(version.sentAt)}-${String(index)}`}>
              <ListItemText
                primary={<UserText>{version.text}</UserText>}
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
