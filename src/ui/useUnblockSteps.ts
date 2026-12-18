import { readBrowserKind } from '@/domain/browserKind'

import { useI18n } from './useI18n'

export function useUnblockSteps(): string {
  const { t } = useI18n()
  const kind = readBrowserKind(navigator.userAgent)
  return kind === 'other'
    ? t('notifications.permission.denied')
    : t(`notifications.unblock.${kind}`)
}
