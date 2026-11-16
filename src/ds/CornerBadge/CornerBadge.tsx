// Local design system: a tinted round button over the bottom right corner of
// a picture (the pen of an avatar), the small primary Fab of twake-mui: a
// bare icon button there is a blue pen on the photo, which does not show.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Fab, Tooltip } from '@linagora/twake-mui'

export function CornerBadge({
  children,
  icon,
  label,
  onClick,
  'data-testid': testId
}: {
  children: ReactNode
  /** What the button draws. */
  icon: ReactNode
  /** The name of the button, read by screen readers and shown in a tip. */
  label: string
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    // `isolate`: the Fab has the z-index of a floating button (1050); in its
    // own stacking context it never paints over a sticky header outside
    <Box
      sx={{
        position: 'relative',
        display: 'inline-flex',
        isolation: 'isolate'
      }}
    >
      {children}
      <Box sx={{ position: 'absolute', right: -8, bottom: -8 }}>
        <Tooltip title={label} describeChild>
          <Fab
            size="small"
            color="primary"
            aria-label={label}
            data-testid={testId}
            onClick={onClick}
          >
            {icon}
          </Fab>
        </Tooltip>
      </Box>
    </Box>
  )
}
