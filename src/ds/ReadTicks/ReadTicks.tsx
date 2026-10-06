// Local design system: the ticks of a message of the user, as Telegram draws
// them: one once the server has it, two in blue once someone read it (the
// shape tells it, not the colour alone). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { Done, DoneAll } from '@/ds/icons'

export interface ReadTicksProps {
  isRead: boolean
  /** What screen readers say: « Sent », « Read ». */
  label: string
}

export function ReadTicks({ isRead, label }: ReadTicksProps): ReactElement {
  const Tick = isRead ? DoneAll : Done
  return (
    <Box
      component="span"
      role="img"
      aria-label={label}
      data-testid="read-ticks"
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
