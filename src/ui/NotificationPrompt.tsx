import { useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText
} from '@linagora/twake-mui'

import { reloadPage } from '@/app/reloadPage'
import { STORAGE_KEYS } from '@/domain/extensions'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useSyncWebPush } from './useSyncWebPush'
import { useUnblockSteps } from './useUnblockSteps'

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

/** Hidden while the date kept on this device is in the future. */
function isSnoozed(): boolean {
  return (
    Number(localStorage.getItem(STORAGE_KEYS.notificationPromptSnoozed)) >
    Date.now()
  )
}

/**
 * On arrival, explains why the browser will ask for notifications and asks
 * on the click of « Turn on » (browsers refuse a request without a click).
 * With the permission blocked, gives the steps of the browser and « Reload ».
 * « Later », Escape and the X hide it for 7 days on this device.
 *
 * How it works: the state is read once at mount (`useState` initialiser),
 * then only `isOpen` changes. Shown when the permission is `denied` (whatever the wish), or
 * `default` with the wish on.
 *
 * Used by: RoomsScreen, beside NotificationsWatcher (never in Twake Space).
 */
export function NotificationPrompt(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const syncWebPush = useSyncWebPush()
  const steps = useUnblockSteps()
  const [device] = useState(() => app.notifications.fetchNotificationDevice())
  const [isOpen, setOpen] = useState(
    () =>
      (device.permission === 'denied' ||
        (device.permission === 'default' && device.preferences.browser)) &&
      !isSnoozed()
  )
  if (!isOpen) return null
  const isDenied = device.permission === 'denied'

  const later = (): void => {
    localStorage.setItem(
      STORAGE_KEYS.notificationPromptSnoozed,
      String(Date.now() + SNOOZE_MS)
    )
    setOpen(false)
  }
  // Saves the wish first, then reloads: the page starts with it on
  const reload = (): void => {
    void app.notifications
      .saveNotificationDevice(
        { ...device.preferences, browser: true },
        'pointer'
      )
      .then(reloadPage)
  }
  const enable = (): void => {
    void app.notifications
      .saveNotificationDevice(device.preferences, 'pointer')
      .then(syncWebPush)
    setOpen(false)
  }

  return (
    <Dialog
      open
      onClose={later}
      aria-labelledby="notification-prompt-title"
      data-testid="notification-prompt"
    >
      <ClosableDialogTitle
        id="notification-prompt-title"
        focusesTitle
        onClose={later}
      >
        {t('notifications.prompt.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <DialogContentText>
          {t(
            isDenied
              ? 'notifications.prompt.deniedText'
              : 'notifications.prompt.text'
          )}
        </DialogContentText>
        {isDenied ? <DialogContentText>{steps}</DialogContentText> : null}
      </DialogContent>
      <DialogActions>
        <Button data-testid="notification-prompt-later" onClick={later}>
          {t('notifications.prompt.later')}
        </Button>
        {isDenied ? (
          <Button
            variant="contained"
            data-testid="notification-prompt-reload"
            onClick={reload}
          >
            {t('notifications.prompt.reload')}
          </Button>
        ) : (
          <Button
            variant="contained"
            data-testid="notification-prompt-enable"
            onClick={enable}
          >
            {t('notifications.prompt.enable')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
