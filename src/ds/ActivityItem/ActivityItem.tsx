// Local design system: the body of a line of the Activity (D179): avatar,
// who and what they did, time, room, and the message quoted under a grey
// bar. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface ActivityItemProps {
  avatar: ReactNode
  /** The author, in bold. */
  actor?: string | null
  /** What they did. */
  action: ReactNode
  time: string
  room: string
  quote?: string | null
}

export function ActivityItem({
  avatar,
  actor,
  action,
  time,
  room,
  quote
}: ActivityItemProps): ReactElement {
  return (
    <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0, flex: 1 }}>
      {avatar}
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline' }}>
          <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
            {actor ? <Box component="strong">{actor} </Box> : null}
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {action}
            </Box>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {time}
          </Typography>
        </Box>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{ display: 'block' }}
        >
          {room}
        </Typography>
        {quote ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              mt: 0.5,
              pl: 1,
              borderLeft: 3,
              borderColor: 'divider',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}
          >
            {quote}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}
