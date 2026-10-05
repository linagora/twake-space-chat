// Local design system: « Pierre is typing… » between the timeline and the
// composer. Its line is always there, empty or not, so that the timeline
// never moves when someone starts or stops typing. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

export function TypingIndicator({
  label
}: {
  /** Null when nobody types. */
  label: string | null
}): ReactElement {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      component="div"
      aria-live="polite"
      data-testid="typing-indicator"
      noWrap
      sx={{ height: 20, px: 3, fontStyle: 'italic' }}
    >
      {label}
    </Typography>
  )
}
