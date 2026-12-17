// The small buttons of the row under the text of the composer: 32 px, every icon 20 px,
// (Clément, 2026-11-14; 24 was too big, were 26 and 16 before).
import { Plus } from '@linagora/twake-icons'
import { useMediaQuery, useTheme, type Theme } from '@linagora/twake-mui'

import { CAN_HOVER } from '../hover'
import { AddCircle } from '../icons'
import { pressable } from '../motion'
import { type ComposerLayout } from './types'

export const ROW_BUTTON = 32
// Compact: the pill field and the round buttons beside it share one height
export const COMPACT_FIELD = 46
export const ROW_ICON = 20
// Optical size: the Scribe sparkle looks bigger than the other glyphs at 20 (Clément, 2026-11-14).
export const SCRIBE_ICON = 19
export const rowButtonSx = {
  width: ROW_BUTTON,
  height: ROW_BUTTON,
  flex: 'none',
  ...pressable
} as const

/**
 * A tool of the row shown as open (« Aa », the Scribe): a grey disc in
 * Modern; in Compact the light tint of the primary colour (the designers'
 * #E3F1FF is the primary at 12%) and a primary icon.
 */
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

/**
 * What the « + » looks like: a small tool of the row in Modern; in Compact a
 * round button as tall as the field, the light primary of the theme (the designers'
 * #D2E9FF) under a primary icon, as tall as the round Send. The hover tint
 * applies to a mouse only (a tap leaves none, D634).
 *
 * Used by: AttachMenu.
 */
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
      // `primary.main` and `primary.light` are both light blue in the dark
      // scheme: the icon takes the dark contrast text there to stay readable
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

/** A phone: below 769 px (`md`). */
export function useIsPhone(): boolean {
  const theme = useTheme()
  return useMediaQuery(theme.breakpoints.down('md'))
}

/**
 * The colour of the icons of the row: the primary text on a phone, where the
 * designer draws them dark (Figma « mobile modern composer », 2026-12-09), the
 * secondary text from 769 px up.
 */
export function useRowColor(): 'text.primary' | 'text.secondary' {
  return useIsPhone() ? 'text.primary' : 'text.secondary'
}
