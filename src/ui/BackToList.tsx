import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'
import { IconButton, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { useI18n } from './useI18n'

/**
 * On a phone, where one pane shows at a time: back to the list. The list of
 * conversations, unless another one is given (the sections of the settings).
 */
export function BackToList({
  to = '/',
  label
}: {
  to?: string
  label?: string
}): ReactElement | null {
  const { t } = useI18n()
  const navigate = useNavigate()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  if (!isNarrow) return null
  return (
    <IconButton
      aria-label={label ?? t('regions.back')}
      title={label ?? t('regions.back')}
      data-testid="back-to-list"
      onClick={() => {
        void navigate(to)
      }}
    >
      <Icon icon={Previous} />
    </IconButton>
  )
}
