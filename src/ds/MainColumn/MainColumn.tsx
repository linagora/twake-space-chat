// Local design system: a page in the main view as wide as the blocks of the
// settings (610 px), centred, the room list beside it (Create, folders).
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
        maxWidth: 610,
        mx: 'auto',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {children}
    </Box>
  )
}
