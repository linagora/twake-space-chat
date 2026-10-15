// Local design system: a polite live region, visually hidden, that stays in the
// page so that a change of its text is announced.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

export function LiveAnnouncement({ text }: { text: string }): ReactElement {
  return (
    <Box
      role="status"
      aria-live="polite"
      aria-atomic="true"
      sx={{
        position: 'absolute',
        width: 1,
        height: 1,
        overflow: 'hidden',
        clip: 'rect(0 0 0 0)',
        whiteSpace: 'nowrap'
      }}
    >
      {text}
    </Box>
  )
}
