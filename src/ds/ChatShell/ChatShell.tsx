// Local design system: the frame of the chat screen, as in the Twake Space
// mockups: a grey background, white rounded panes. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

export interface ChatShellProps {
  /** Shown above the panes (a security notice). */
  banner?: ReactNode
  /** Navigation pane. */
  start: ReactNode
  main: ReactNode
  /** Side pane, hidden when absent. */
  end?: ReactNode
}

export function ChatShell({
  banner,
  start,
  main,
  end
}: ChatShellProps): ReactElement {
  const theme = useTheme()
  const pane = {
    backgroundColor: theme.palette.background.paper,
    borderRadius: 4,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0
  } as const

  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.palette.background.default
      }}
    >
      {banner}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', gap: 1, p: 1 }}>
        <Box component="nav" sx={{ ...pane, width: 300, flexShrink: 0 }}>
          {start}
        </Box>
        <Box component="main" sx={{ ...pane, flex: 1, minWidth: 0 }}>
          {main}
        </Box>
        {end ? (
          <Box
            component="aside"
            sx={{ ...pane, width: 320, flexShrink: 0, overflowY: 'auto' }}
          >
            {end}
          </Box>
        ) : null}
      </Box>
    </Box>
  )
}
