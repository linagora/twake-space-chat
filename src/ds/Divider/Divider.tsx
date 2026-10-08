// Local design system: the lines between the messages. « Today », « Monday 5
// October » between two days; the « New messages » line above the first
// message that was unread when the room opened, as the Flutter Twake Chat
// draws it: a rule, then the words in the middle. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

function Divider({
  label,
  testId,
  isRule
}: {
  label: string
  testId: string
  isRule: boolean
}): ReactElement {
  return (
    <Box
      role="separator"
      data-testid={testId}
      sx={{
        mt: isRule ? 2 : 1,
        px: 2,
        py: 1,
        ...(isRule && { borderTop: 1, borderColor: 'divider' }),
        textAlign: 'center',
        typography: 'caption',
        color: 'text.secondary'
      }}
    >
      {label}
    </Box>
  )
}

export function DayDivider({ label }: { label: string }): ReactElement {
  return <Divider label={label} testId="day-divider" isRule={false} />
}

export function NewMessagesDivider({ label }: { label: string }): ReactElement {
  return <Divider label={label} testId="new-messages" isRule />
}
