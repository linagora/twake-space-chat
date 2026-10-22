// Local design system: holds a floating button at the bottom right of a
// scrolling panel. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function FabDock({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box
      sx={{
        position: 'sticky',
        bottom: 16,
        display: 'flex',
        justifyContent: 'flex-end',
        pr: 2,
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto', boxShadow: 6 }
      }}
    >
      {children}
    </Box>
  )
}
