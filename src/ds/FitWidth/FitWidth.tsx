import type { ReactElement, ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * Keeps a trigger within its column: the trigger of twake-mui ContactPopover
 * is an inline-block as wide as its text, so a long Matrix id ran under what
 * stands beside it instead of ending in an ellipsis.
 */
export function FitWidth({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box sx={{ minWidth: 0, '& [role="button"]': { maxWidth: '100%' } }}>
      {children}
    </Box>
  )
}
