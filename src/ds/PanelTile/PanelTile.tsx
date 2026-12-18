import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { CAN_HOVER } from '@/ds/hover'

export interface PanelTileProps {
  icon: ReactNode
  label: string
  isActive?: boolean
  disabled?: boolean
  onClick: (anchor: HTMLElement) => void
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
        px: 0.25,
        py: isDense ? 1 : 1.5,
        borderRadius: 3,
        color: 'primary.main',
        backgroundColor: isActive ? 'action.selected' : 'background.paper',
        [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
        'html[data-embedded] &': { border: 1, borderColor: 'divider' }
      }}
    >
      {icon}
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
