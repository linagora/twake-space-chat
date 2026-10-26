// Local design system: a small grey centred line among the messages (who
// created, added, renamed or left). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function RoomLine({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box
      data-testid="room-line"
      sx={{
        px: 2,
        py: 0.5,
        textAlign: 'center',
        typography: 'caption',
        color: 'text.secondary'
      }}
    >
      {children}
    </Box>
  )
}
