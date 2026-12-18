import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function PrimaryIcon({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        color: 'primary.main',
        '& svg, & svg *': { fill: 'currentColor' },
        '& svg [fill="none"]': { fill: 'none' }
      }}
    >
      {children}
    </Box>
  )
}
