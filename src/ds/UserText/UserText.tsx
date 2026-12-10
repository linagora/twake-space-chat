// Local design system: the words a user wrote, shown as written.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * Text typed by a person: its line breaks kept, a word longer than its box
 * (a link) broken rather than scrolled sideways, and its own direction (`dir`
 * auto: Arabic and Hebrew read from right to left).
 *
 * Used by: MessageVersionsDialog.
 */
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
