// Local design system: a square action of the info panel, icon above its
// label, as in the mockups (Mute, Search). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

export interface PanelTileProps {
  icon: ReactNode
  label: string
  isActive?: boolean
  disabled?: boolean
  onClick: () => void
  'data-testid'?: string
}

export function PanelTile({
  icon,
  label,
  isActive = false,
  disabled = false,
  onClick,
  'data-testid': testId
}: PanelTileProps): ReactElement {
  const theme = useTheme()
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      aria-pressed={isActive}
      data-testid={testId}
      sx={{
        flex: 1,
        flexDirection: 'column',
        gap: 0.5,
        py: 1.5,
        borderRadius: 3,
        color: theme.palette.primary.main,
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
