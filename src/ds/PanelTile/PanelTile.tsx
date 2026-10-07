// Local design system: a square action of the info panel, icon above its
// label, as in the mockups (Mute, Search). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

export interface PanelTileProps {
  icon: ReactNode
  label: string
  isActive?: boolean
  disabled?: boolean
  /** `anchor`: the tile, to open a menu beside it. */
  onClick: (anchor: HTMLElement) => void
  /** The tile opens a menu: no pressed state then. */
  hasMenu?: boolean
  'data-testid'?: string
}

export function PanelTile({
  icon,
  label,
  isActive = false,
  disabled = false,
  onClick,
  hasMenu = false,
  'data-testid': testId
}: PanelTileProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  return (
    <ButtonBase
      onClick={event => {
        onClick(event.currentTarget)
      }}
      disabled={disabled}
      aria-pressed={hasMenu ? undefined : isActive}
      aria-haspopup={hasMenu ? 'menu' : undefined}
      data-testid={testId}
      sx={{
        flex: 1,
        flexDirection: 'column',
        gap: 0.5,
        py: 1.5,
        borderRadius: 3,
        // A white card on the grey of the panel, a blue icon, a dark label
        // (Twake Chat mockup)
        color: palette.primary.main,
        backgroundColor: isActive
          ? palette.action.selected
          : palette.background.paper,
        '&:hover': { backgroundColor: palette.action.hover }
      }}
    >
      {icon}
      <Typography variant="caption" sx={{ color: palette.text.primary }}>
        {label}
      </Typography>
    </ButtonBase>
  )
}

/** The tiles of the panel, two a row: a long label wraps, never squeezes. */
export function PanelTiles({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: 1,
        px: 2
      }}
    >
      {children}
    </Box>
  )
}
