// Local design system: an entry of an actions menu: icon, label, and in red
// when it destroys something (Delete chat, Leave). Candidate for twake-ui.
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
  /** Opens a second menu. */
  hasSubmenu?: boolean
  /** Drawn at the end (an arrow to a submenu). */
  trailing?: ReactNode
  disabled?: boolean
  'data-testid'?: string
  /** Gets the click, whose input method analytics reads (`inputOf`). */
  onClick: (event: MouseEvent<HTMLElement>) => void
}): ReactElement {
  const isDense = useDense()
  return (
    <MenuItem
      dense={isDense}
      aria-haspopup={hasSubmenu ? 'menu' : undefined}
      // twake-mui colours the icon of a menu item with a rule of two classes:
      // the icon takes the colour from here, not from its own sx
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
