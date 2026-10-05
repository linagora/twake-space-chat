import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'
import { IconButton, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { useI18n } from './useI18n'

/** On a phone, where one pane shows at a time: back to the list. */
export function BackToList(): ReactElement | null {
  const { t } = useI18n()
  const navigate = useNavigate()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  if (!isNarrow) return null
  return (
    <IconButton
      aria-label={t('regions.back')}
      title={t('regions.back')}
      data-testid="back-to-list"
      onClick={() => {
        void navigate('/')
      }}
    >
      <Icon icon={Previous} />
    </IconButton>
  )
}
