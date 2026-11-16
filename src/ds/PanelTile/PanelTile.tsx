// Local design system: a square action of the info panel, icon above its
// label, as in the mockups (Mute, Search). The one row of actions of the
// info of a room and of the profile of a person (D355). Candidate for
// twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { CAN_HOVER } from '@/ds/hover'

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
  const isDense = useDense()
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
        minWidth: 0,
        // Little side padding: « Rechercher » holds on one line at 360 px
        px: 0.25,
        py: isDense ? 1 : 1.5,
        borderRadius: 3,
        // A white card on the grey of the panel, a blue icon, a dark label
        // (Twake Chat mockup)
        color: 'primary.main',
        backgroundColor: isActive ? 'action.selected' : 'background.paper',
        [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
        // On the paper of the page inside Twake Space (D158)
        'html[data-embedded] &': { border: 1, borderColor: 'divider' }
      }}
    >
      {icon}
      {/* A label is one line, never hyphenated nor broken (D711, which
          reverses the hyphens of the audit of 2026-11-09): the tile makes
          room, or the locale is shorter */}
      <Typography
        variant="caption"
        sx={{
          color: 'text.primary',
          maxWidth: '100%',
          textAlign: 'center',
          whiteSpace: 'nowrap'
        }}
      >
        {label}
      </Typography>
    </ButtonBase>
  )
}

/** The tiles of the panel share its row, with a narrow gap and margin so that a label holds on one line. */
export function PanelTiles({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'grid',
        gridAutoFlow: 'column',
        gridAutoColumns: 'minmax(0, 1fr)',
        gap: 0.75,
        px: 1.5
      }}
    >
      {children}
    </Box>
  )
}
