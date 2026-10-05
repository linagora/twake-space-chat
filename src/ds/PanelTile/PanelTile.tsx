// Local design system: a square action of the info panel, icon above its
// label, as in the mockups (Mute, Search). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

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
        // dark: the label stays readable on the grey of the tile (AA)
        color: theme.palette.primary.dark,
        backgroundColor: isActive
          ? theme.palette.action.selected
          : theme.palette.action.hover,
        '&:hover': { backgroundColor: theme.palette.action.selected }
      }}
    >
      {icon}
      <Typography variant="caption" color="text.primary">
        {label}
      </Typography>
    </ButtonBase>
  )
}
