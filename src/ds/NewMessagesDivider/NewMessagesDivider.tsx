// Local design system: the « New messages » line above the first message
// that was unread when the room opened. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Divider } from '@linagora/twake-mui'

export function NewMessagesDivider({ label }: { label: string }): ReactElement {
  return (
    <Divider
      role="separator"
      data-testid="new-messages"
      sx={{
        mx: 3,
        mt: 2,
        mb: 0.5,
        typography: 'caption',
        fontWeight: 600,
        color: 'error.main',
        '&::before, &::after': { borderColor: 'error.main' }
      }}
    >
      {label}
    </Divider>
  )
}
