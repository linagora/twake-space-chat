// The close button of a twake-mui Snackbar that stays until closed
// (WCAG 2.2.1).
import { type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'

import { IconAction } from '@/ds/IconAction/IconAction'

import { useI18n } from './useI18n'

export function ToastClose({ onClose }: { onClose: () => void }): ReactElement {
  const { t } = useI18n()
  return (
    <IconAction
      size="small"
      label={t('common.close')}
      data-testid="toast-close"
      onClick={onClose}
    >
      <Icon icon={Cross} size={16} />
    </IconAction>
  )
}
