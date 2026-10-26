import { useEffect, useSyncExternalStore, type ReactElement } from 'react'
import { useLocation } from 'react-router'

import { Alert, Button } from '@linagora/twake-mui'

import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

// ponytail: one module-level notice (the menus that delete are gone by the
// time it shows); a store per app if several accounts ever delete at once
let deletedRoomId: string | null = null
const listeners = new Set<() => void>()
function setDeleted(roomId: string | null): void {
  deletedRoomId = roomId
  listeners.forEach(listener => {
    listener()
  })
}

/** Shows « Chat deleted » with Undo once `deleteChat` succeeded (D186). */
export function announceDeletedChat(roomId: string): void {
  setDeleted(roomId)
}

/**
 * The notice of Delete chat: it stays until closed, or until the user opens
 * a room (no timer, WCAG 2.2.1 for a notice with an action).
 */
export function DeletedChatNotice(): ReactElement {
  const { app } = useChatApp()
  const { t } = useI18n()
  const roomId = useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => deletedRoomId
  )
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname.startsWith('/rooms/')) setDeleted(null)
  }, [pathname])
  return (
    <PaneSnackbar
      open={roomId !== null}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      onClose={(_event, reason) => {
        if (reason !== 'clickaway') setDeleted(null)
      }}
      data-testid="chat-deleted-notice"
    >
      <Alert
        severity="success"
        role="status"
        action={
          <Button
            color="inherit"
            size="small"
            data-testid="chat-deleted-undo"
            onClick={() => {
              if (roomId !== null) {
                void app.rooms.undeleteChat(roomId, 'pointer').then(result => {
                  if (result.ok) setDeleted(null)
                  return result
                })
              }
            }}
          >
            {t('header.undoDelete')}
          </Button>
        }
        onClose={() => {
          setDeleted(null)
        }}
      >
        {t('header.deleted')}
      </Alert>
    </PaneSnackbar>
  )
}
