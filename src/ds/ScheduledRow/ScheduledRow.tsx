// Local design system: a row of the scheduled messages of a room (#1185):
// the words as typed, the time it goes under them, its actions at the end.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ListItem, Typography } from '@linagora/twake-mui'

/**
 * One scheduled message, a list item. The actions sit at the end of the
 * row, and go under the text when the pane is too narrow for both.
 *
 * Used by: ScheduledMessagesView.
 */
export function ScheduledRow({
  text,
  time,
  children
}: {
  text: string
  /** « 14:30 », when it goes. */
  time: string
  /** Its actions: icon buttons. */
  children: ReactNode
}): ReactElement {
  return (
    <ListItem
      divider
      data-testid="scheduled-message"
      sx={{ alignItems: 'flex-start', columnGap: 1, flexWrap: 'wrap' }}
    >
      <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
        <Typography
          variant="body2"
          data-testid="scheduled-text"
          dir="auto"
          // As typed: its line breaks kept, a word longer than the row cut
          sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {text}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {time}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flex: 'none', ml: 'auto' }}>{children}</Box>
    </ListItem>
  )
}
