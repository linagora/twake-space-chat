// Local design system: should it go upstream to twake-ui? Yes, as a layout of
// a list, a main area and an optional side panel (docs/twake-mui-gaps.md).
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

export interface ThreePaneProps {
  /** Navigation column. */
  start: ReactNode
  main: ReactNode
  /** Side panel, hidden when absent. */
  end?: ReactNode
  'data-testid'?: string
}

export function ThreePane({
  start,
  main,
  end,
  'data-testid': testId
}: ThreePaneProps): ReactElement {
  const theme = useTheme()
  const panel = {
    flexShrink: 0,
    overflowY: 'auto',
    borderColor: theme.palette.divider,
    backgroundColor: theme.palette.background.paper
  } as const

  return (
    <Box
      data-testid={testId}
      sx={{ display: 'flex', height: '100%', minHeight: 0 }}
    >
      <Box component="nav" sx={{ ...panel, width: 320, borderRight: 1 }}>
        {start}
      </Box>
      <Box
        component="main"
        sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}
      >
        {main}
      </Box>
      {end ? (
        <Box component="aside" sx={{ ...panel, width: 340, borderLeft: 1 }}>
          {end}
        </Box>
      ) : null}
    </Box>
  )
}
