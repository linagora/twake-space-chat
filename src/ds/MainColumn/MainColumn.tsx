import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function MainColumn({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {children}
    </Box>
  )
}
