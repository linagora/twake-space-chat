// Local design system: the title of a group in a list, light, without the
// band of `ListSubheader`. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

export function SectionTitle({ children }: { children: string }): ReactElement {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      component="h2"
      sx={{ display: 'block', px: 3, pt: 1.5, pb: 0.5, fontWeight: 600 }}
    >
      {children}
    </Typography>
  )
}
