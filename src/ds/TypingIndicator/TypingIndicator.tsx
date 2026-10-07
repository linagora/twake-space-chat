// Local design system: « Pierre is typing… » over the bottom edge of the
// timeline, just above the composer. It takes no room of its own: the
// timeline never moves when someone starts or stops typing, and nothing
// stands empty between the messages and the composer. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export function TypingIndicator({
  label,
  sx
}: {
  /** Null when nobody types. */
  label: string | null
  /** Its place and shape: the composer puts it on its edge. */
  sx?: Record<string, unknown>
}): ReactElement {
  return (
    <Box sx={{ position: 'relative', height: 0 }}>
      <Typography
        variant="caption"
        color="text.secondary"
        component="div"
        aria-live="polite"
        data-testid="typing-indicator"
        noWrap
        sx={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          px: 3,
          py: 0.25,
          fontStyle: 'italic',
          backgroundColor: label ? 'background.paper' : 'transparent',
          pointerEvents: 'none',
          ...sx
        }}
      >
        {label}
      </Typography>
    </Box>
  )
}
