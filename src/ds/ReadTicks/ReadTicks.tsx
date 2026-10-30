// Local design system: the ticks of a message of the user, as Telegram draws
// them: a clock while it goes to the server, one tick once the server has
// it, two in blue once someone read it (the shape tells it, not the colour
// alone). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { Done, DoneAll, Schedule } from '@/ds/icons'

export interface ReadTicksProps {
  isRead: boolean
  /** On its way to the server: a clock in place of the ticks. */
  isSending?: boolean
  /** What screen readers say: « Sending… », « Sent », « Read ». */
  label: string
  'data-testid'?: string
}

export function ReadTicks({
  isRead,
  isSending = false,
  label,
  'data-testid': testId = 'read-ticks'
}: ReadTicksProps): ReactElement {
  const Tick = isSending ? Schedule : isRead ? DoneAll : Done
  return (
    <Box
      component="span"
      role="img"
      aria-label={label}
      data-testid={testId}
      data-read={isRead}
      sx={{
        display: 'inline-flex',
        flexShrink: 0,
        color: isRead ? 'primary.main' : 'text.secondary'
      }}
    >
      <Tick width={16} height={16} fill="currentColor" aria-hidden />
    </Box>
  )
}
