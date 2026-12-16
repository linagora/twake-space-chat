// Local design system: a block of code or of secrets to copy, in the font
// of a terminal on a tinted ground.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

/**
 * Text the reader copies as it is (a token, environment variables): monospace,
 * on the hover tint of the theme (`theme.vars`, so it follows the dark
 * scheme), lines kept and long words broken instead of overflowing.
 *
 * Used by: BotTokenPanel.
 */
export function CodeBlock({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      component="pre"
      data-testid={testId}
      sx={{
        m: 0,
        p: 1,
        borderRadius: 1,
        backgroundColor: palette.action.hover,
        color: palette.text.primary,
        fontFamily: 'monospace',
        fontSize: '0.875rem',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all'
      }}
    >
      {children}
    </Box>
  )
}
