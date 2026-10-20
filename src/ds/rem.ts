// Local design system: a size of text that follows the text size of the
// settings (D261), where a component sets one of its own in pixels: the
// `pxToRem` of the theme, which `TextScale` scales.
import { type Theme } from '@mui/material/styles'

export const rem =
  (px: number) =>
  (theme: Theme): string =>
    theme.typography.pxToRem(px)
