import { type MouseEvent, type ReactElement, type ReactNode } from 'react'

import { ListItemIcon, ListItemText, MenuItem } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

export function MenuAction({
  icon,
  label,
  isDestructive = false,
  hasSubmenu = false,
  trailing,
  ...props
}: {
  icon: ReactNode
  label: string
  isDestructive?: boolean
  hasSubmenu?: boolean
  trailing?: ReactNode
  disabled?: boolean
  'data-testid'?: string
  onClick: (event: MouseEvent<HTMLElement>) => void
}): ReactElement {
  const isDense = useDense()
  return (
    <MenuItem
      dense={isDense}
      aria-haspopup={hasSubmenu ? 'menu' : undefined}
      sx={
        isDestructive
          ? {
              color: 'error.main',
              '& .MuiListItemIcon-root': { color: 'error.main' }
            }
          : undefined
      }
      {...props}
    >
      <ListItemIcon>{icon}</ListItemIcon>
      <ListItemText primary={label} />
      {trailing}
    </MenuItem>
  )
}
