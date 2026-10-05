// Local design system: a block of the info panel, title above its content.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography, useTheme } from '@linagora/twake-mui'

export interface PanelCardProps {
  title: string
  children: ReactNode
  /** A control beside the content (copy button). */
  action?: ReactNode
}

export function PanelCard({
  title,
  children,
  action
}: PanelCardProps): ReactElement {
  const theme = useTheme()
  return (
    <Box
      sx={{
        mx: 2,
        mb: 1.5,
        p: 1.5,
        borderRadius: 3,
        backgroundColor: theme.palette.action.hover
      }}
    >
      <Typography variant="caption" color="text.secondary" component="h3">
        {title}
      </Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            typography: 'body2',
            overflowWrap: 'anywhere',
            whiteSpace: 'pre-wrap'
          }}
        >
          {children}
        </Box>
        {action}
      </Box>
    </Box>
  )
}
