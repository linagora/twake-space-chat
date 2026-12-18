import { useCallback } from 'react'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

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
