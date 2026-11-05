import { type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { useI18n } from './useI18n'

/**
 * A thread is read only from its window (D575), and its card may be far up: this
 * says why the room stays unread, and opens it.
 */
export function UnreadThreadBanner({
  threadId,
  onOpen
}: {
  threadId: string
  onOpen: (threadId: string) => void
}): ReactElement {
  const { t } = useI18n()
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
