// Local design system: the header of a pane: avatar, title, subtitle,
// actions. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import {
  Avatar,
  Box,
  getInitials,
  nameToColor,
  Typography
} from '@linagora/twake-mui'

export interface PaneHeaderProps {
  title: string
  subtitle?: string
  /** Shows the initials of `title` in an avatar. */
  withAvatar?: boolean
  actions?: ReactNode
  /** h1 for the main area, h2 elsewhere. */
  level?: 1 | 2
}

export function PaneHeader({
  title,
  subtitle,
  withAvatar = false,
  actions,
  level = 2
}: PaneHeaderProps): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 2,
        minHeight: 56,
        borderBottom: 1,
        borderColor: 'divider',
        flexShrink: 0
      }}
    >
      {withAvatar ? (
        <Avatar size="s" color={nameToColor(title)}>
          {getInitials(title, '')}
        </Avatar>
      ) : null}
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
