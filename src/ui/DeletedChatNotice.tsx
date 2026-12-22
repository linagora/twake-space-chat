import { useEffect } from 'react'
import { useLocation } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'

import { dismissToasts, showToast } from './toasts'
import { type Translate } from './useI18n'

const KIND = 'chat-deleted'

export function announceDeletedChat(
  app: ChatApp,
  roomId: string,
  t: Translate
): void {
  showToast({
    kind: KIND,
    message: t('header.deleted'),
    testId: 'chat-deleted-notice',
    action: close => (
      <Button
        color="inherit"
        size="small"
        data-testid="chat-deleted-undo"
        onClick={() => {
          void app.rooms.undeleteChat(roomId, 'pointer').then(result => {
            if (result.ok) close()
            return result
          })
        }}
      >
        {t('header.undoDelete')}
      </Button>
    )
  })
}

export function DeletedChatNotice(): null {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname.startsWith('/rooms/')) dismissToasts(KIND)
  }, [pathname])
  return null
}
