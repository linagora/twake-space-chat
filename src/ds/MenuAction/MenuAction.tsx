// Local design system: an entry of an actions menu: icon, label, and in red
// when it destroys something (Delete chat, Leave). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { ListItemIcon, ListItemText, MenuItem } from '@linagora/twake-mui'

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
  /** Opens a second menu. */
  hasSubmenu?: boolean
  /** Drawn at the end (an arrow to a submenu). */
  trailing?: ReactNode
  disabled?: boolean
  'data-testid'?: string
  onClick: () => void
}): ReactElement {
  return (
    <MenuItem
      aria-haspopup={hasSubmenu ? 'menu' : undefined}
      sx={isDestructive ? { color: 'error.main' } : undefined}
      {...props}
    >
      <ListItemIcon sx={isDestructive ? { color: 'inherit' } : undefined}>
        {icon}
      </ListItemIcon>
      <ListItemText primary={label} />
      {trailing}
    </MenuItem>
  )
}
