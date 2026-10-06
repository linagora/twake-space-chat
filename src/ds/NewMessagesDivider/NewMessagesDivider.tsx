// Local design system: the « New messages » line above the first message
// that was unread when the room opened, as the Flutter Twake Chat draws it:
// a rule, then the words in the middle. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

export function NewMessagesDivider({ label }: { label: string }): ReactElement {
  return (
    <Box
      role="separator"
      data-testid="new-messages"
      sx={{
        mt: 2,
        px: 2,
        py: 1,
        borderTop: 1,
        borderColor: 'divider',
        textAlign: 'center',
        typography: 'caption',
        color: 'text.secondary'
      }}
    >
      {label}
    </Box>
  )
}
