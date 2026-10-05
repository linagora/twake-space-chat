// Local design system: the header of a pane: avatar, title, subtitle,
// actions. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface PaneHeaderProps {
  title: string
  subtitle?: string
  /** A picture before the title. */
  avatar?: ReactNode
  actions?: ReactNode
  /** h1 for the main area, h2 elsewhere. */
  level?: 1 | 2
}

export function PaneHeader({
  title,
  subtitle,
  avatar,
  actions,
  level = 2
}: PaneHeaderProps): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 3,
        minHeight: 64,
        borderBottom: 1,
        borderColor: 'divider',
        flexShrink: 0
      }}
    >
      {avatar}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="h5" component={level === 1 ? 'h1' : 'h2'} noWrap>
          {title}
        </Typography>
        {subtitle ? (
          <Typography
            variant="caption"
            color="text.secondary"
            component="p"
            noWrap
          >
            {subtitle}
          </Typography>
        ) : null}
      </Box>
      {actions}
    </Box>
  )
}
