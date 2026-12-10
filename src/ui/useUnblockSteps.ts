import { readBrowserKind } from '@/domain/browserKind'

import { useI18n } from './useI18n'

/**
 * The steps that let this browser show notifications again, worded for its
 * family (the generic line for one we do not know).
 *
 * Used by: NotificationPrompt, NotificationSettings.
 */
export function useUnblockSteps(): string {
  const { t } = useI18n()
  const kind = readBrowserKind(navigator.userAgent)
  return kind === 'other'
    ? t('notifications.permission.denied')
    : t(`notifications.unblock.${kind}`)
}
