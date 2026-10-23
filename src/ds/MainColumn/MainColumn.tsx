// Local design system: a page in the main view, the whole width of it, the
// room list beside it (Create, folders; D326, full width since D340).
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
