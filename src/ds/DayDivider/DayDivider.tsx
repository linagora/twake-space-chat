// Local design system: « Today », « Monday 5 October » between the messages
// of two days. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

export function DayDivider({ label }: { label: string }): ReactElement {
  return (
    <Box
      role="separator"
      data-testid="day-divider"
      sx={{
        mt: 1,
        px: 2,
        py: 1,
        textAlign: 'center',
        typography: 'caption',
        color: 'text.secondary'
      }}
    >
      {label}
    </Box>
  )
}
