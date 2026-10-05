// Local design system: « Today », « Monday 5 October » between the messages
// of two days. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Divider } from '@linagora/twake-mui'

export function DayDivider({ label }: { label: string }): ReactElement {
  return (
    <Divider
      role="separator"
      data-testid="day-divider"
      sx={{
        mx: 3,
        mt: 2,
        mb: 0.5,
        typography: 'caption',
        color: 'text.secondary'
      }}
    >
      {label}
    </Divider>
  )
}
