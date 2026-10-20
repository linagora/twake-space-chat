// Local design system: a control over the bottom right corner of a picture
// (the pen of an avatar). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function CornerBadge({
  children,
  badge
}: {
  children: ReactNode
  badge: ReactNode
}): ReactElement {
  return (
    <Box sx={{ position: 'relative', display: 'inline-flex' }}>
      {children}
      <Box sx={{ position: 'absolute', right: -8, bottom: -8 }}>{badge}</Box>
    </Box>
  )
}
