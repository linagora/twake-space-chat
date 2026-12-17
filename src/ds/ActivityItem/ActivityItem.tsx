import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

export interface ActivityItemProps {
  avatar: ReactNode
  actor?: string | null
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
