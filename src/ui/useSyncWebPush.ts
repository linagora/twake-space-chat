import { useCallback } from 'react'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * Sets the push of this device up (or down) as the preferences say, with the
 * texts of the notification in the language shown. Resolves to whether push
 * is on, `undefined` without a push gateway.
 *
 * Why a hook: three screens sync with the same words; the function keeps its
 * identity while the language stays, so an Effect may list it.
 *
 * Used by: NotificationsWatcher, NotificationPrompt, NotificationSettings.
 */
export function useSyncWebPush(): () => Promise<boolean | undefined> {
  const { app } = useChatApp()
  const { t, lang } = useI18n()
  return useCallback(async () => {
    return app.notifications.syncWebPush?.({
      lang,
      body: t('notifications.pushBody'),
      inRoom: t('notifications.pushInRoom'),
      encryptedBody: t('notifications.pushEncryptedBody'),
      callBody: t('call.isCalling'),
      quietCallBody: t('notifications.pushCallStarted'),
      callAnswer: t('call.joinTitle'),
      callDecline: t('call.decline'),
      assistantBody: t('notifications.pushAssistantRequest')
    })
  }, [app, lang, t])
}
