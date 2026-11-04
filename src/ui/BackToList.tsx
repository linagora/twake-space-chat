import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'
import { useMediaQuery, useTheme } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { Menu, MenuOpen } from '@/ds/icons'

import { useI18n } from './useI18n'

/**
 * On a phone, where one pane shows at a time: back to the list. The list of
 * conversations, unless another one is given (the sections of the settings).
 * On a large screen only with `wideTo`, where the arrow goes there.
 */
export function BackToList({
  to = '/',
  label,
  wideTo
}: {
  to?: string
  label?: string
  wideTo?: string
}): ReactElement | null {
  const { t } = useI18n()
  const navigate = useNavigate()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  if (!isNarrow && wideTo === undefined) return null
  return (
    <IconAction
      label={label ?? t('regions.back')}
      data-testid="back-to-list"
      onClick={() => {
        void navigate(isNarrow ? to : (wideTo ?? to))
      }}
    >
      <Icon icon={Previous} />
    </IconAction>
  )
}

/**
 * On a large screen: puts the room list away, or brings it back (a call
 * takes the width it leaves).
 */
export function ListFoldButton({
  isFolded,
  onToggle
}: {
  isFolded: boolean
  onToggle: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  if (isNarrow) return null
  const label = isFolded ? t('regions.showList') : t('regions.hideList')
  return (
    <IconAction
      label={label}
      aria-expanded={!isFolded}
      data-testid="fold-list"
      onClick={onToggle}
    >
      <Icon icon={isFolded ? Menu : MenuOpen} />
    </IconAction>
  )
}
