// Local design system: the frame of the chat screen, as in the Twake Space
// mockups: grey side panes, a white main area, no gap between them.
// Candidate for twake-ui.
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
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  const sidePane = {
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflowY: 'auto',
    backgroundColor: palette.background.default
  } as const

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {banner}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <Box component="nav" sx={{ ...sidePane, width: 280 }}>
          {start}
        </Box>
        <Box
          component="main"
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: palette.background.paper
          }}
        >
          {main}
        </Box>
        {end ? (
          <Box component="aside" sx={{ ...sidePane, width: 360 }}>
            {end}
          </Box>
        ) : null}
      </Box>
    </Box>
  )
}
