import { createContext, useContext } from 'react'

import { Plus } from '@linagora/twake-icons'
import { useMediaQuery, useTheme, type Theme } from '@linagora/twake-mui'

import { CAN_HOVER } from '../hover'
import { AddCircle } from '../icons'
import { pressable } from '../motion'
import { type ComposerLayout } from './types'

export const ROW_BUTTON = 32
export const COMPACT_FIELD = 46
export const ROW_ICON = 20
export const CLOSE_ICON = 14
export const SCRIBE_ICON = 19
export const rowButtonSx = {
  width: ROW_BUTTON,
  height: ROW_BUTTON,
  flex: 'none',
  ...pressable
} as const

export function openedLook(
  theme: Theme,
  layout: ComposerLayout
): Record<string, string> {
  if (layout === 'new') return { backgroundColor: 'action.selected' }
  return {
    backgroundColor: theme.alpha(theme.vars.palette.primary.main, 0.12),
    color: theme.vars.palette.primary.main
  }
}

export function useAttachLook(layout: ComposerLayout): {
  sx: Record<string, unknown>
  icon: typeof AddCircle
  iconSize: number
} {
  const theme = useTheme()
  const rowColor = useRowColor()
  if (layout === 'new')
    return {
      sx: { ...rowButtonSx, color: rowColor },
      icon: AddCircle,
      iconSize: ROW_ICON
    }
  const { primary } = theme.vars.palette
  return {
    icon: Plus,
    iconSize: 16,
    sx: {
      ...pressable,
      width: COMPACT_FIELD,
      height: COMPACT_FIELD,
      flex: 'none',
      '&&': { borderRadius: '50%' },
      color: primary.main,
      ...theme.applyStyles('dark', { color: primary.contrastText }),
      backgroundColor: primary.light,
      [CAN_HOVER]: {
        '&:hover': {
          backgroundColor: `color-mix(in srgb, ${primary.light}, #000 5%)`
        }
      }
    }
  }
}

export const PhoneSizedArea = createContext(false)

export function useIsRealPhone(): boolean {
  const theme = useTheme()
  return useMediaQuery(theme.breakpoints.down('md'))
}

export function useIsPhone(): boolean {
  const isRealPhone = useIsRealPhone()
  const isPhoneSized = useContext(PhoneSizedArea)
  return isRealPhone || isPhoneSized
}

export function useRowColor(): 'text.primary' | 'text.secondary' {
  return useIsPhone() ? 'text.primary' : 'text.secondary'
}
