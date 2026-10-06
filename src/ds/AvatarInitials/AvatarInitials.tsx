// Local design system: initials drawn by CSS, for an avatar inside a button
// named otherwise: not a visible text the name of the button would have to
// hold (axe label-content-name-mismatch).
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

export function AvatarInitials({
  initials
}: {
  initials: string
}): ReactElement {
  return (
    <Box
      component="span"
      sx={{ '&::before': { content: JSON.stringify(initials) } }}
    />
  )
}
