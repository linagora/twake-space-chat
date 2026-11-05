import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * A followed thread is read only from its window (D575), and its card may be far
 * up: this says why the room stays unread, and opens it. Asked again as the
 * count of the room changes.
 */
export function UnreadThreadBanner({
  roomId,
  unread,
  onOpen
}: {
  roomId: string
  unread: number
  onOpen: (threadId: string) => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: threadId } = useQuery({
    queryKey: chatKeys.unreadThread(accountKey, roomId, unread),
    queryFn: () => app.threads.fetchUnreadThread(roomId),
    enabled: unread > 0
  })
  if (unread === 0 || !threadId) return null
  return (
    <Alert
      severity="info"
      data-testid="unread-thread"
      action={
        <Button
          data-testid="unread-thread-open"
          onClick={() => {
            onOpen(threadId)
          }}
        >
          {t('chat.unreadThreadOpen')}
        </Button>
      }
    >
      {t('chat.unreadThread')}
    </Alert>
  )
}
