import { type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'

import { IconAction } from '@/ds/IconAction/IconAction'

import { useI18n } from './useI18n'

export function IntentWindowActions({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <IconAction
      label={t('common.close')}
      onClick={onClose}
      data-testid="direct-chat-intent-close"
    >
      <Icon icon={Cross} />
    </IconAction>
  )
}
