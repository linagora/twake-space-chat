import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

export function Kbd({
  children,
  wrap = false
}: {
  children: ReactNode
  wrap?: boolean
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      component="kbd"
      sx={{
        px: 0.75,
        borderRadius: '6px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: palette.background.paper,
        fontFamily: 'inherit',
        display: wrap ? 'inline-block' : undefined,
        whiteSpace: wrap ? 'normal' : 'nowrap'
      }}
    >
      {children}
    </Box>
  )
}
