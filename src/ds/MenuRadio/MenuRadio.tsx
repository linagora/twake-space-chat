// Local design system: a choice among others in a menu, the current one
// checked, the names of the list aligned. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { ListItemIcon, ListItemText, MenuItem } from '@linagora/twake-mui'

import { Done } from '@/ds/icons'

export function MenuRadio({
  label,
  isChecked,
  onClick,
  ...props
}: {
  label: string
  isChecked: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <MenuItem
      role="menuitemradio"
      aria-checked={isChecked}
      selected={isChecked}
      onClick={onClick}
      {...props}
    >
      <ListItemIcon sx={{ visibility: isChecked ? 'visible' : 'hidden' }}>
        <Icon icon={Done} />
      </ListItemIcon>
      <ListItemText primary={label} />
    </MenuItem>
  )
}
