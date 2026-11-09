// Local design system: a size of text that follows the text size of the
// settings (D261), where a component sets one of its own in pixels: the
// `pxToRem` of the theme, which `TextScale` scales.
import { type Theme } from '@mui/material/styles'

export const rem =
  (px: number) =>
  (theme: Theme): string =>
    theme.typography.pxToRem(px)

/**
 * The size of the text typed in a field: `px` (scaled as `rem`), and never
 * under 16 px on a touch screen, under which iOS zooms the page into the
 * field and does not zoom back out (mobile-native §4, Dxxx). Spread into the
 * `sx` of the field. Used by the composer and its code block.
 */
export const typedTextSize = (px: number): object => ({
  fontSize: rem(px),
  '@media (pointer: coarse)': {
    fontSize: (theme: Theme): string =>
      `max(16px, ${theme.typography.pxToRem(px)})`
  }
})
