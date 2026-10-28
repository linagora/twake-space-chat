// Local design system: a progress indicator centred in the space it takes
// (a list or a panel that loads). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, CircularProgress } from '@linagora/twake-mui'

export function Loading({
  label,
  padding = 3
}: {
  /** What a screen reader says (« Loading »). */
  label: string
  /** Theme spacing units around the indicator. */
  padding?: number
}): ReactElement {
  return (
    <Box
      // The indicator turns as a square box: its corners would pass the
      // edge and flick a scrollbar on and off in a dialog (#806). The
      // circle stays inside the box, so clipping them hides nothing
      sx={{
        display: 'flex',
        justifyContent: 'center',
        p: padding,
        overflow: 'hidden'
      }}
    >
      <CircularProgress aria-label={label} />
    </Box>
  )
}
