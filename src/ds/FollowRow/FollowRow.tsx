// Local design system: a page to follow in a list, at the measures of a room
// row (32 px avatar, 56 px high, same margins and type): its picture, its
// name, a line under it, and its action on the right (D89). Candidate for
// twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface FollowRowProps {
  avatar: ReactNode
  name: string
  detail: string
  action: ReactNode
  'data-testid'?: string
}

export function FollowRow({
  avatar,
  name,
  detail,
  action,
  'data-testid': testId
}: FollowRowProps): ReactElement {
  return (
    <Box
      component="li"
      data-testid={testId}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        mx: 1,
        px: 1,
        py: 1,
        minHeight: 56
      }}
    >
      {avatar}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle2" component="div" noWrap>
          {name}
        </Typography>
        <Typography
          variant="caption"
          component="div"
          color="text.secondary"
          noWrap
        >
          {detail}
        </Typography>
      </Box>
      {action}
    </Box>
  )
}
