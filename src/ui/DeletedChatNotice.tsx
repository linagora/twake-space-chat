import { useEffect } from 'react'
import { useLocation } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'

import { dismissToasts, showToast } from './toasts'
import { type Translate } from './useI18n'

const KIND = 'chat-deleted'

/**
 * Shows « Chat deleted » with Undo once `deleteChat` succeeded (D186, D374):
 * a toast with an action, so it stays until closed, or until a room opens.
 * Used by RoomHeaderMenu and RoomRowMenu.
 */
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

/**
 * Closes the « Chat deleted » toasts once the user opens a room (D374): it
 * watches the path of the router, the one thing outside React it follows.
 * Mounted once by RoomsScreen; it draws nothing.
 */
export function DeletedChatNotice(): null {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname.startsWith('/rooms/')) dismissToasts(KIND)
  }, [pathname])
  return null
}
