// Local design system: a list with its main action floating over its end
// (« new conversation » over the room list), as the Twake Chat mockup draws
// it. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Fab, Tooltip } from '@linagora/twake-mui'

export interface FloatingActionProps {
  label: string
  icon: ReactNode
  onClick: () => void
  /** What the button floats over. */
  children: ReactNode
  'data-testid'?: string
}

export function FloatingAction({
  label,
  icon,
  onClick,
  children,
  'data-testid': testId
}: FloatingActionProps): ReactElement {
  return (
    <Box
      sx={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      <Tooltip
        title={label}
        describeChild
        // No fade: half-faded, it fails the contrast (AA)
        slotProps={{ transition: { timeout: 0 } }}
      >
        <Fab
          aria-label={label}
          data-testid={testId}
          onClick={onClick}
          sx={theme => ({
            position: 'absolute',
            right: 16,
            bottom: 16,
            width: 50,
            height: 50,
            borderRadius: '12px',
            color: theme.vars.palette.primary.dark,
            // The light blue of a selected conversation, opaque over the rows
            backgroundColor: `color-mix(in srgb, ${theme.vars.palette.primary.main} 16%, ${theme.vars.palette.background.paper})`,
            '&:hover': {
              backgroundColor: `color-mix(in srgb, ${theme.vars.palette.primary.main} 24%, ${theme.vars.palette.background.paper})`
            }
          })}
        >
          {icon}
        </Fab>
      </Tooltip>
      {children}
    </Box>
  )
}

/** At the end of the list: its last row scrolls clear of the button. */
export function FloatingActionSpacer(): ReactElement {
  return <Box sx={{ flexShrink: 0, height: 80 }} />
}
