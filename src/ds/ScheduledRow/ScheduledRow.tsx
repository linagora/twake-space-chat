import { type ReactElement, type ReactNode } from 'react'

import { Box, ListItem, Typography } from '@linagora/twake-mui'

export function ScheduledRow({
  text,
  time,
  children
}: {
  text: string
  time: string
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
