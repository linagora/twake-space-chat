// Local design system: who has read, under the newest message each one read
// (D470), as small avatars or as a line of names. Nothing to press: the
// « Seen » submenu of the message lists them all, with the time (D327).
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Tooltip, Typography } from '@linagora/twake-mui'

import { AvatarStack } from '@/ds/AvatarStack/AvatarStack'

/** Avatars past this many are a count. */
const MAX_AVATARS = 5

export interface SeenByProps {
  variant: 'avatars' | 'names'
  /** « Seen by Alice, Bob and 2 others »: the line, or the name of the avatars. */
  label: string
  /** One per reader, in their order. */
  avatars: readonly ReactNode[]
  /** Under a message on the right: the row ends at its right edge. */
  isEnd?: boolean
}

export function SeenBy({
  variant,
  label,
  avatars,
  isEnd = false
}: SeenByProps): ReactElement {
  const rest = avatars.length - MAX_AVATARS
  return (
    <Box
      data-testid="seen-by"
      data-variant={variant}
      sx={{
        display: 'flex',
        justifyContent: isEnd ? 'flex-end' : 'flex-start',
        mt: 0.25
      }}
    >
      {variant === 'names' ? (
        <Typography variant="caption" color="text.secondary" noWrap>
          {label}
        </Typography>
      ) : (
        <Tooltip title={label}>
          <Box
            role="img"
            aria-label={label}
            sx={{ display: 'inline-flex', alignItems: 'center', px: 0.25 }}
          >
            <AvatarStack>{avatars.slice(0, MAX_AVATARS)}</AvatarStack>
            {rest > 0 ? (
              <Typography
                component="span"
                variant="caption"
                color="text.secondary"
                aria-hidden
                sx={{ ml: 0.5 }}
              >
                +{rest}
              </Typography>
            ) : null}
          </Box>
        </Tooltip>
      )}
    </Box>
  )
}
