import { type ReactElement, type ReactNode } from 'react'

import { CssBaseline, ThemeProvider, type Theme } from '@linagora/twake-mui'

import { type TextSize } from '@/ui/displayPreferences'

const SCALES: Record<TextSize, number> = { small: 0.9, normal: 1, large: 1.15 }

/**
 * The text size of the settings, over the whole app (D261): every size of
 * the type ramp of twake-mui and every `pxToRem` of its components times the
 * scale. Never CSS `zoom`: menus and tooltips, placed from the coordinates
 * of the window, opened away from their button.
 */
export function scaleText(theme: Theme, scale: number): Theme {
  if (scale === 1) return theme
  const typography = { ...theme.typography }
  const styles: [string, unknown][] = Object.entries(theme.typography)
  for (const [name, style] of styles) {
    if (typeof style !== 'object' || style === null) continue
    const { fontSize } = style as { fontSize?: unknown }
    if (typeof fontSize === 'number')
      Object.assign(typography, {
        [name]: { ...style, fontSize: fontSize * scale }
      })
  }
  typography.fontSize = theme.typography.fontSize * scale
  typography.pxToRem = (px: number) => theme.typography.pxToRem(px * scale)
  return { ...theme, typography }
}

export function TextScale({
  size,
  children
}: {
  size: TextSize
  children: ReactNode
}): ReactElement {
  const scale = SCALES[size]
  if (scale === 1) return <>{children}</>
  return (
    <ThemeProvider theme={(outer: Theme) => scaleText(outer, scale)}>
      {/* The body text too, which the baseline of twake-mui sets */}
      <CssBaseline />
      {children}
    </ThemeProvider>
  )
}
