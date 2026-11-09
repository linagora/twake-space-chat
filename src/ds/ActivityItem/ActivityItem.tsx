// Local design system: the body of a line of the Activity (D179), as the
// « activity » mockup of Twake Matrix: avatar, who and what they did, time,
// room, and the message quoted under them behind a thin line. Candidate for
// twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

export interface ActivityItemProps {
  /** 48 px, as the mockup. */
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
    <Box sx={{ minWidth: 0, flex: 1 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        {avatar}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Typography
              variant="body2"
              noWrap
              // A capital first (D209), the author's Matrix id as it is
              // (D383); with no author, the action starts the line
              className={capitalisedName(actor ?? '')}
              sx={{
                flex: 1,
                minWidth: 0,
                fontSize: rem(14),
                letterSpacing: '0.25px'
              }}
            >
              {actor ? (
                <Box
                  component="span"
                  sx={{ color: 'text.primary', fontWeight: 500 }}
                >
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
              // The action of the row shows here on hover
              data-gives-way
              sx={{
                color: 'text.secondary',
                fontWeight: 500,
                letterSpacing: '0.5px',
                px: 0.5
              }}
            >
              {time}
            </Typography>
          </Box>
          <Typography
            variant="caption"
            noWrap
            sx={{
              display: 'block',
              color: 'text.secondary',
              fontWeight: 500,
              letterSpacing: '0.5px'
            }}
          >
            {room}
          </Typography>
        </Box>
      </Box>
      {quote ? (
        // Under the avatar's right half, as far from the right edge
        <Box sx={{ py: '5px', px: '36px' }}>
          <Typography
            variant="caption"
            sx={{
              pl: 1,
              color: 'text.secondary',
              borderLeft: 1,
              borderColor: 'divider',
              fontSize: rem(11),
              fontWeight: 500,
              lineHeight: rem(13),
              letterSpacing: '0.4px',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}
          >
            {quote}
          </Typography>
        </Box>
      ) : null}
    </Box>
  )
}

/** The day above a group of rows, in the secondary text colour. */
export function ActivityDay({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Typography
      variant="caption"
      component="h2"
      sx={{ color: 'text.secondary' }}
    >
      {children}
    </Typography>
  )
}
