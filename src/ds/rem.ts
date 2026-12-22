import { type Theme } from '@mui/material/styles'

export const rem =
  (px: number) =>
  (theme: Theme): string =>
    theme.typography.pxToRem(px)

export const typedTextSize = (px: number): object => ({
  fontSize: rem(px),
  '@media (pointer: coarse)': {
    fontSize: (theme: Theme): string =>
      `max(16px, ${theme.typography.pxToRem(px)})`
  }
})
