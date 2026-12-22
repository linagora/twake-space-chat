import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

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
