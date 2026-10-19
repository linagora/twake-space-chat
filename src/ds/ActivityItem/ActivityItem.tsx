// Local design system: the body of a line of the Activity (D179): avatar,
// who and what they did, time, room, and the message quoted under a grey
// bar. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface ActivityItemProps {
  avatar: ReactNode
  /** The author, in the primary colour; what they did in the secondary. */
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
    <Box sx={{ display: 'flex', gap: 1, minWidth: 0, flex: 1 }}>
      {avatar}
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline' }}>
          {/* The first line as the name of a row of the room list */}
          <Typography
            variant="body2"
            noWrap
            sx={{
              flex: 1,
              minWidth: 0,
              fontSize: 14,
              fontWeight: 500,
              letterSpacing: '0.25px',
              '&::first-letter': { textTransform: 'uppercase' }
            }}
          >
            {actor ? (
              <Box component="span" sx={{ color: 'text.primary' }}>
                {actor}{' '}
              </Box>
            ) : null}
            <Box
              component="span"
              sx={{ color: 'text.secondary', fontWeight: 400 }}
            >
              {action}
            </Box>
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontWeight: 500 }}
          >
            {time}
          </Typography>
        </Box>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{ display: 'block', fontWeight: 500 }}
        >
          {room}
        </Typography>
        {quote ? (
          // 11 px under a thin line, as the « List table » of Library Twake
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              mt: 0.5,
              pl: 1,
              fontSize: 11,
              fontWeight: 500,
              lineHeight: '13px',
              letterSpacing: '0.4px',
              borderLeft: 1,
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
