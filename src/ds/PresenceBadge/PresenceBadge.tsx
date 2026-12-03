// Local design system: the presence of a person as a dot over the bottom
// right of their avatar (Clément, 2026-10-28). Green online, amber away, no
// dot offline. The dot is decoration: the presence text says it.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { EASE_OUT } from '../motion'

export type PresenceDotState = 'online' | 'away' | 'offline'

export function PresenceBadge({
  children,
  state,
  size
}: {
  children: ReactNode
  /** null while the presence is unknown or hidden: no dot. */
  state: PresenceDotState | null
  /** The avatar diameter: the dot is 10 px up to 40, else 12. */
  size: number
}): ReactElement {
  const theme = useTheme()
  const dot = size > 40 ? 12 : 10
  const colour =
    state === 'online'
      ? theme.vars.palette.success.main
      : theme.vars.palette.warning.main
  return (
    <Box sx={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
      {children}
      {state === 'online' || state === 'away' ? (
        <Box
          component="span"
          aria-hidden
          data-testid="presence-dot"
          data-state={state}
          sx={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: dot,
            height: dot,
            borderRadius: '50%',
            backgroundColor: colour,
            // The ring in the colour behind the avatar
            boxShadow: `0 0 0 2px ${theme.vars.palette.background.paper}`,
            // Nothing on first render: only a later change fades
            transition: `background-color 150ms ${EASE_OUT}`,
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' }
          }}
        />
      ) : null}
    </Box>
  )
}
