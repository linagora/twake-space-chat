// Local design system: avatars side by side, each overlapping the last.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function AvatarStack({
  children
}: {
  children: readonly ReactNode[]
}): ReactElement {
  return (
    <Box component="span" sx={{ display: 'inline-flex', ml: 1 }} aria-hidden>
      {children.map((child, index) => (
        <Box
          key={index}
          component="span"
          sx={{ display: 'flex', ml: index === 0 ? 0 : -0.75 }}
        >
          {child}
        </Box>
      ))}
    </Box>
  )
}
