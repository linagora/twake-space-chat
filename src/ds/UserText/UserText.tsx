import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function UserText({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box
      component="span"
      dir="auto"
      sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
    >
      {children}
    </Box>
  )
}
